#!/usr/bin/env python3
"""Load test for the ProcureIntelligence API (asyncio + httpx).

Sizing by measurement: virtual users call the API for a fixed time and the
tool reports latency percentiles, errors and throughput per endpoint.
`ask` and `plan-check` call language models and cost money; keep users low.
See deploy/loadtest/README.md.  Importable without side effects.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import random
import signal
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Awaitable, Callable, Optional

import httpx

SCENARIOS = ("reads", "ask", "plan-check", "timeline", "mixed")
MODEL_BOUND = {"ask", "plan-check", "mixed"}
MIXED_WEIGHTS = (("reads", 70), ("timeline", 10), ("ask", 15), ("plan-check", 5))

QUESTIONS = [
    "What causes delays in bid evaluation?",
    "Why do civil works contracts take longer to award?",
    "What are common risks in consulting services procurement?",
    "How does contract management affect project delivery?",
]
TIMELINE_BODIES = [
    {"countryCode": "KE", "procGroup": "CW", "methodCode": "RFB", "estimatedValueUsd": 5000000,
     "description": "Rehabilitation of 40 km of rural roads", "plannedTenderStart": "2027-03-01"},
    {"countryCode": "BD", "procGroup": "GO", "methodCode": "RFQ"},
    {"countryCode": "ZM", "procGroup": "CS", "methodCode": "QCBS", "estimatedValueUsd": 800000},
    {"countryCode": "PE", "procGroup": "NC", "methodCode": "RFB", "plannedTenderStart": "2027-06-15"},
]
PLAN_TEXT = (
    "Procurement plan. Activity: supply of 20 laptops. Method: Request for Quotations. "
    "Estimated cost: USD 30,000. Review: post. Planned notice: 2027-03-01; award: 2027-04-15; "
    "contract signature: 2027-05-01. Financing: IDA credit. Responsible: project procurement officer."
)


# ---------------------------------------------------------------- maths
def percentile(values: list[float], q: float) -> Optional[float]:
    """q in 0..100, linear interpolation between ranks; None for no data."""
    if not values:
        return None
    s = sorted(values)
    if len(s) == 1:
        return float(s[0])
    pos = (len(s) - 1) * q / 100.0
    lo, hi = math.floor(pos), math.ceil(pos)
    return float(s[lo] + (s[hi] - s[lo]) * (pos - lo))


def summarize(samples: list[tuple[float, Optional[str]]], elapsed: float) -> dict:
    """samples: (latency seconds, error key or None). Latency stats use every
    sample that got a response or timed out (all of them)."""
    lat = [s[0] for s in samples]
    errors = Counter(e for _, e in samples if e)
    n = len(samples)
    nerr = sum(errors.values())
    return {
        "count": n,
        "errors": dict(sorted(errors.items())),
        "error_count": nerr,
        "error_rate": (nerr / n) if n else None,
        "min": min(lat) if lat else None,
        "p50": percentile(lat, 50),
        "p95": percentile(lat, 95),
        "p99": percentile(lat, 99),
        "max": max(lat) if lat else None,
        "throughput": (n / elapsed) if elapsed > 0 else None,
    }


# ---------------------------------------------------------------- thresholds
_METRICS = {"p50", "p95", "p99", "max", "min", "error-rate"}


@dataclass
class Threshold:
    scope: Optional[str]  # group or endpoint label; None = overall
    metric: str
    limit: float

    def text(self) -> str:
        return f"{self.scope + ':' if self.scope else ''}{self.metric}={self.limit:g}"


def parse_asserts(spec: str) -> list[Threshold]:
    out: list[Threshold] = []
    for part in (p.strip() for p in (spec or "").split(",")):
        if not part:
            continue
        if "=" not in part:
            raise ValueError(f"bad threshold {part!r}: expected [scope:]metric=value")
        left, _, right = part.rpartition("=")
        scope, _, metric = left.rpartition(":") if ":" in left else ("", "", left)
        metric = metric.strip()
        if metric not in _METRICS:
            raise ValueError(f"bad threshold {part!r}: metric must be one of {sorted(_METRICS)}")
        try:
            limit = float(right)
        except ValueError:
            raise ValueError(f"bad threshold {part!r}: {right!r} is not a number") from None
        out.append(Threshold(scope.strip() or None, metric, limit))
    return out


def check_thresholds(report: dict, thresholds: list[Threshold]) -> list[str]:
    """Return one message per broken threshold (empty = all hold). A scope with
    no samples cannot be verified and counts as broken."""
    broken = []
    for t in thresholds:
        if t.scope is None:
            stats = report["overall"]
        else:
            stats = report["groups"].get(t.scope) or report["endpoints"].get(t.scope)
        key = "error_rate" if t.metric == "error-rate" else t.metric
        val = None if stats is None else stats.get(key)
        if val is None:
            broken.append(f"{t.text()}: no data to check")
        elif val > t.limit:
            broken.append(f"{t.text()}: measured {val:.4g}")
    return broken


# ---------------------------------------------------------------- scenarios
def scenario_weights(scenario: str) -> list[tuple[str, int]]:
    if scenario == "mixed":
        return list(MIXED_WEIGHTS)
    if scenario in SCENARIOS:
        return [(scenario, 1)]
    raise ValueError(f"unknown scenario {scenario!r}")


def pick_group(rng: random.Random, weights: list[tuple[str, int]]) -> str:
    names, w = zip(*weights)
    return rng.choices(names, weights=w, k=1)[0]


@dataclass
class Fixtures:
    project_ids: list[str] = field(default_factory=list)
    package_ids: list[str] = field(default_factory=list)


@dataclass
class Call:
    group: str
    label: str
    method: str
    path: str
    kwargs: dict = field(default_factory=dict)


def build_call(group: str, rng: random.Random, fx: Fixtures) -> Call:
    if group == "reads":
        options = ["list", "dashboard"]
        if fx.project_ids:
            options.append("project")
        if fx.package_ids:
            options.append("package")
        what = rng.choice(options)
        if what == "list":
            return Call(group, "GET /v1/projects", "GET", "/v1/projects", {"params": {"limit": 20}})
        if what == "dashboard":
            return Call(group, "GET /v1/dashboard", "GET", "/v1/dashboard")
        if what == "project":
            return Call(group, "GET /v1/projects/{id}", "GET", f"/v1/projects/{rng.choice(fx.project_ids)}")
        return Call(group, "GET /v1/packages/{id}", "GET", f"/v1/packages/{rng.choice(fx.package_ids)}")
    if group == "timeline":
        return Call(group, "POST /v1/timeline-predictions", "POST", "/v1/timeline-predictions",
                    {"json": rng.choice(TIMELINE_BODIES)})
    if group == "ask":
        return Call(group, "POST /v1/ask", "POST", "/v1/ask", {"json": {"question": rng.choice(QUESTIONS)}})
    if group == "plan-check":
        pid = rng.choice(fx.package_ids) if fx.package_ids else "P000000/UNKNOWN"
        # multipart form (the endpoint takes a form, not JSON)
        return Call(group, "POST /v1/packages/{id}/plan-check", "POST", f"/v1/packages/{pid}/plan-check",
                    {"files": {"text": (None, PLAN_TEXT), "checks": (None, "scope-clarity,schedule")}})
    raise ValueError(group)


# ---------------------------------------------------------------- run
@dataclass
class Config:
    base_url: str
    token: str = ""
    scenario: str = "reads"
    users: int = 5
    duration: float = 30.0
    ramp: float = 0.0
    think: float = 0.0
    timeout: float = 120.0
    metrics_url: Optional[str] = None
    seed: Optional[int] = None


class Recorder:
    def __init__(self) -> None:
        self.rows: list[tuple[str, str, float, Optional[str]]] = []  # group,label,latency,error

    def add(self, group: str, label: str, latency: float, error: Optional[str]) -> None:
        self.rows.append((group, label, latency, error))


async def one_call(client: httpx.AsyncClient, call: Call, timeout: float, rec: Recorder) -> Optional[httpx.Response]:
    t0 = time.perf_counter()
    err: Optional[str] = None
    resp = None
    try:
        resp = await asyncio.wait_for(client.request(call.method, call.path, **call.kwargs), timeout)
        if resp.status_code >= 400:
            err = str(resp.status_code)
    except asyncio.CancelledError:
        raise
    except asyncio.TimeoutError:
        err = "TotalTimeout"
    except Exception as e:  # never crash on a request: count it
        err = type(e).__name__
    rec.add(call.group, call.label, time.perf_counter() - t0, err)
    return resp


async def prepare(client: httpx.AsyncClient, cfg: Config) -> Fixtures:
    """Take project and package ids from the live data (reads, plan-check)."""
    fx = Fixtures()
    needs = {g for g, _ in scenario_weights(cfg.scenario)}
    if not needs & {"reads", "plan-check"}:
        return fx
    r = await client.get("/v1/projects", params={"limit": 20})
    if r.status_code == 401:
        raise SystemExit("setup failed: 401 from /v1/projects (check the token)")
    r.raise_for_status()
    fx.project_ids = [p["projectId"] for p in r.json().get("projects", [])]
    for pid in fx.project_ids[:8]:
        try:
            m = await client.get(f"/v1/monitoring/projects/{pid}")
            if m.status_code == 200:
                fx.package_ids += [p["packageId"] for p in m.json().get("packageList", [])[:5]]
        except httpx.HTTPError:
            continue
        if len(fx.package_ids) >= 20:
            break
    if not fx.project_ids:
        raise SystemExit("setup failed: /v1/projects returned no projects")
    if "plan-check" in needs and not fx.package_ids:
        raise SystemExit("setup failed: found no package ids for plan-check")
    return fx


def _numbers(obj: Any, prefix: str = "") -> dict[str, float]:
    out: dict[str, float] = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            out.update(_numbers(v, f"{prefix}{k}."))
    elif isinstance(obj, (int, float)) and not isinstance(obj, bool):
        out[prefix.rstrip(".")] = float(obj)
    return out


async def sample_memory(client: httpx.AsyncClient, url: str, stop: asyncio.Event, out: list[dict], every: float = 5.0) -> None:
    """Poll a JSON metrics endpoint; keep numeric fields whose name mentions memory/rss.
    Silently does nothing when the endpoint is absent or not JSON."""
    t0 = time.perf_counter()
    while not stop.is_set():
        try:
            r = await client.get(url, timeout=10)
            if r.status_code == 200:
                nums = {k: v for k, v in _numbers(r.json()).items() if any(w in k.lower() for w in ("rss", "mem"))}
                if nums:
                    out.append({"t": round(time.perf_counter() - t0, 1), **nums})
        except Exception:
            pass
        try:
            await asyncio.wait_for(stop.wait(), every)
        except asyncio.TimeoutError:
            pass


async def user_loop(i: int, client: httpx.AsyncClient, cfg: Config, fx: Fixtures, rec: Recorder,
                    t_start: float, weights: list[tuple[str, int]]) -> None:
    rng = random.Random(None if cfg.seed is None else cfg.seed + i)
    delay = (i * cfg.ramp / cfg.users) if cfg.users > 0 else 0
    if delay:
        await asyncio.sleep(delay)
    end = t_start + cfg.duration
    while time.monotonic() < end:
        await one_call(client, build_call(pick_group(rng, weights), rng, fx), cfg.timeout, rec)
        if cfg.think > 0:
            await asyncio.sleep(min(cfg.think, max(0.0, end - time.monotonic())))
        else:
            await asyncio.sleep(0)  # let others run even if calls fail instantly


def build_report(cfg: Config, rec: Recorder, elapsed: float, memory: list[dict], interrupted: bool) -> dict:
    def stats(rows):
        return summarize([(r[2], r[3]) for r in rows], elapsed)
    rows = list(rec.rows)
    groups = sorted({r[0] for r in rows})
    labels = sorted({r[1] for r in rows})
    report = {
        "config": {"base_url": cfg.base_url, "scenario": cfg.scenario, "users": cfg.users,
                   "duration": cfg.duration, "ramp": cfg.ramp, "think": cfg.think, "timeout": cfg.timeout},
        "elapsed": elapsed,
        "interrupted": interrupted,
        "overall": stats(rows),
        "groups": {g: stats([r for r in rows if r[0] == g]) for g in groups},
        "endpoints": {l: stats([r for r in rows if r[1] == l]) for l in labels},
        "memory": memory,
    }
    return report


async def run_load(cfg: Config, transport: Optional[httpx.AsyncBaseTransport] = None) -> dict:
    headers = {"Authorization": f"Bearer {cfg.token}"} if cfg.token else {}
    limits = httpx.Limits(max_connections=max(10, cfg.users * 2), max_keepalive_connections=max(10, cfg.users))
    timeout = httpx.Timeout(cfg.timeout)
    rec = Recorder()
    memory: list[dict] = []
    async with httpx.AsyncClient(base_url=cfg.base_url.rstrip("/"), headers=headers, timeout=timeout,
                                 limits=limits, transport=transport) as client:
        fx = await prepare(client, cfg)
        weights = scenario_weights(cfg.scenario)
        stop = asyncio.Event()
        t_start = time.monotonic()
        users = [asyncio.create_task(user_loop(i, client, cfg, fx, rec, t_start, weights)) for i in range(cfg.users)]
        sampler = None
        if cfg.metrics_url:
            sampler = asyncio.create_task(sample_memory(client, cfg.metrics_url, stop, memory))
        interrupted = False
        try:
            loop = asyncio.get_running_loop()
            try:
                loop.add_signal_handler(signal.SIGINT, lambda: [u.cancel() for u in users])
            except (NotImplementedError, RuntimeError, ValueError):
                pass
            results = await asyncio.gather(*users, return_exceptions=True)
            interrupted = any(isinstance(r, asyncio.CancelledError) for r in results)
        except asyncio.CancelledError:
            interrupted = True
            for u in users:
                u.cancel()
            await asyncio.gather(*users, return_exceptions=True)
        finally:
            try:
                asyncio.get_running_loop().remove_signal_handler(signal.SIGINT)
            except Exception:
                pass
            stop.set()
            if sampler:
                await asyncio.gather(sampler, return_exceptions=True)
        elapsed = time.monotonic() - t_start
    return build_report(cfg, rec, elapsed, memory, interrupted)


# ---------------------------------------------------------------- output
def _fmt(v: Optional[float], nd: int = 2) -> str:
    return "-" if v is None else f"{v:.{nd}f}"


def format_table(report: dict) -> str:
    cols = ["count", "err", "min", "p50", "p95", "p99", "max", "req/s"]
    rows = [("OVERALL", report["overall"])]
    rows += [(f"[{g}]", s) for g, s in report["groups"].items()] if report["config"]["scenario"] == "mixed" else []
    rows += list(report["endpoints"].items())
    w = max([len(r[0]) for r in rows] + [8])
    lines = [f"{'endpoint':<{w}}  " + "  ".join(f"{c:>7}" for c in cols)]
    for name, s in rows:
        cells = [str(s["count"]), str(s["error_count"]), _fmt(s["min"]), _fmt(s["p50"]), _fmt(s["p95"]),
                 _fmt(s["p99"]), _fmt(s["max"]), _fmt(s["throughput"])]
        lines.append(f"{name:<{w}}  " + "  ".join(f"{c:>7}" for c in cells))
    lines.append("(latencies in seconds)")
    for name, s in rows:
        if s["errors"]:
            lines.append(f"errors {name}: " + ", ".join(f"{k} x{v}" for k, v in s["errors"].items()))
    mem = report.get("memory") or []
    if mem:
        key = next(k for k in mem[0] if k != "t")
        vals = [m[key] for m in mem if key in m]
        lines.append(f"server memory ({key}): first {vals[0]:.0f}, last {vals[-1]:.0f}, max {max(vals):.0f} ({len(vals)} samples)")
    if report.get("interrupted"):
        lines.append("INTERRUPTED: partial results")
    return "\n".join(lines)


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Load test the ProcureIntelligence API.")
    p.add_argument("--base-url", required=True, help="e.g. http://localhost:8000 (the /v1 prefix is added)")
    p.add_argument("--token-file", help="file holding the bearer token (or set LOADTEST_TOKEN)")
    p.add_argument("--scenario", choices=SCENARIOS, default="reads")
    p.add_argument("--users", type=int, default=5, help="concurrent virtual users")
    p.add_argument("--duration", type=float, default=30.0, help="seconds")
    p.add_argument("--ramp", type=float, default=0.0, help="seconds over which users are added evenly")
    p.add_argument("--think", type=float, default=0.0, help="seconds between one user's calls")
    p.add_argument("--timeout", type=float, default=120.0, help="total seconds per request")
    p.add_argument("--out", help="write the JSON results here")
    p.add_argument("--assert", dest="assert_spec", default="",
                   help='thresholds, e.g. "reads:p95=2.0,ask:p95=30,error-rate=0.01"')
    p.add_argument("--metrics-url", help="JSON endpoint to sample server memory from (skipped when absent)")
    p.add_argument("--yes", action="store_true", help="skip the cost warning pause")
    p.add_argument("--seed", type=int, help="seed the random choices")
    return p.parse_args(argv)


def load_token(args: argparse.Namespace) -> str:
    if args.token_file:
        return Path(args.token_file).expanduser().read_text().strip()
    return os.environ.get("LOADTEST_TOKEN", "").strip()


def main(argv: Optional[list[str]] = None, transport: Optional[httpx.AsyncBaseTransport] = None) -> int:
    args = parse_args(argv)
    try:
        thresholds = parse_asserts(args.assert_spec)
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    token = load_token(args)
    if not token:
        print("warning: no token (use --token-file or LOADTEST_TOKEN); expect 401s", file=sys.stderr)
    if args.scenario in MODEL_BOUND and args.users > 2:
        print(f"WARNING: '{args.scenario}' calls language models and costs money; {args.users} users for "
              f"{args.duration:.0f}s may make many paid calls.", file=sys.stderr)
        if not args.yes:
            print("Ctrl-C within 5 s to abort (or pass --yes).", file=sys.stderr)
            try:
                time.sleep(5)
            except KeyboardInterrupt:
                return 130
    cfg = Config(base_url=args.base_url, token=token, scenario=args.scenario, users=args.users,
                 duration=args.duration, ramp=args.ramp, think=args.think, timeout=args.timeout,
                 metrics_url=args.metrics_url, seed=args.seed)
    try:
        report = asyncio.run(run_load(cfg, transport))
    except SystemExit as e:
        print(e, file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        print("interrupted before any results", file=sys.stderr)
        return 130
    print(format_table(report))
    broken = check_thresholds(report, thresholds)
    report["assertions"] = {"checked": [t.text() for t in thresholds], "broken": broken}
    if args.out:
        Path(args.out).write_text(json.dumps(report, indent=2))
        print(f"results written to {args.out}")
    for b in broken:
        print(f"THRESHOLD BROKEN {b}")
    if thresholds and not broken:
        print("all thresholds hold")
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main())
