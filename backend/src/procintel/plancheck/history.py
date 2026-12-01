"""The plan's dates and method against what past packages did, as numbered facts the checks can cite (H1, H2, ...).

The benchmark is the one /assess uses: tender notice to award for packages of the same group and method (procintel.prediction.stats).
A plan states a contract signature, which comes after the award, so the planned time from notice to signature is longer than the
planned award time: the fact says so rather than hiding it.
"""
from __future__ import annotations

from datetime import date

from dateutil import parser as dates

from procintel.insights import recommendations
from procintel.plancheck.extract import DATES
from procintel.prediction.stats import MIN_BENCH_N, PROC_GROUP_LABELS

ORDER = DATES                       # the planned steps in the order they happen


def _date(v) -> date | None:
    try:
        return dates.parse(str(v), dayfirst=False, default=None).date() if v else None
    except (ValueError, OverflowError, TypeError):
        return None


def method_code(plan_method: str | None, methods: list[dict], fallback: str | None) -> str | None:
    """The method code for the plan's wording ('Request for Bids' -> RFB), else the package's own."""
    want = (plan_method or "").strip().lower()
    for m in methods:
        if want and (want == m["code"].lower() or want == m["label"].lower() or m["label"].lower() in want):
            return m["code"]
    return fallback


def facts(group: str, fields: dict, bench: dict, methods: list[dict], package_method: str | None) -> list[dict]:
    """[{"id": "H1", "kind": "schedule" | "method", "text": ...}]."""
    out: list[dict] = []
    label = PROC_GROUP_LABELS.get(group, group)
    code = method_code(fields["method"]["value"], methods, package_method)
    labels = {m["code"]: m["label"] for m in methods}
    steps = [(d, _date(fields[d]["value"])) for d in ORDER]
    steps = [(d, v) for d, v in steps if v]
    if len(steps) < 2:
        out.append({"kind": "schedule", "text": "The plan gives fewer than two planned dates for this package, so its timeline cannot be compared."})
    else:
        misordered = [f"{a} ({va}) is after {b} ({vb})" for (a, va), (b, vb) in zip(steps, steps[1:]) if va > vb]
        if misordered:
            out.append({"kind": "schedule", "text": "Planned dates out of order: " + "; ".join(misordered) + "."})
        start = next((v for d, v in steps if d in ("noticeDate", "biddingDocumentsDate")), None)
        end = next((v for d, v in reversed(steps) if d in ("contractSignatureDate", "evaluationReportDate")), None)
        b = bench.get(f"{group}/{code}") or bench.get(group)
        if start and end and end >= start and b:
            days = (end - start).days
            scope = f"{label} via {labels.get(code, code)}" if bench.get(f"{group}/{code}") else f"{label}"
            out.append({"kind": "schedule", "text": (
                f"The plan has {days} days from {start} to {end}. Comparable packages ({scope}, n={b['n']}) took a median {b['median']:.0f} days "
                f"from tender notice to award (middle half {b['p25']:.0f} to {b['p75']:.0f}, 90th percentile {b['p90']:.0f}). "
                f"The plan's end is a contract signature or evaluation report, which comes at or after the award, so it overstates the planned award time slightly."),
                "records": {"scope": scope, "n": b["n"], "median": b["median"], "p25": b["p25"], "p75": b["p75"], "p90": b["p90"], "plannedDays": days}})
        elif start and end and end < start:
            out.append({"kind": "schedule", "text": f"The plan's end date {end} is before its start date {start}."})
    shares = {k.split("/", 1)[1]: v["n"] for k, v in bench.items() if k.startswith(f"{group}/") and v and v["n"] >= MIN_BENCH_N}
    if shares and code:
        total = sum(shares.values())
        top = sorted(shares.items(), key=lambda kv: -kv[1])[:4]
        mine = shares.get(code)
        usual = ", ".join(f"{labels.get(m, m)} {n / total:.0%}" for m, n in top)
        out.append({"kind": "method", "text": (
            f"Among {label.lower()} packages with a known award time (n={total}) the methods used are: {usual}. "
            + (f"The plan's method ({labels.get(code, code)}) is {mine / total:.0%} of them." if mine else
               f"The plan's method ({labels.get(code, code)}) has too few comparable packages to compare."))})
    out += [{"kind": "method", "text": a["text"]} for a in recommendations.method_alternatives(bench, group, code, labels)] if code else []
    for i, f in enumerate(out, 1):
        f["id"] = f"H{i}"
    return out
