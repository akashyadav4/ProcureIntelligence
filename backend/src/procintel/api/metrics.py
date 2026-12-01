"""What the running API process has done, for sizing and alarms: requests and their latency by route, requests in flight, memory, the views cache.

Counted in-process (each replica has its own numbers: the scraper reads every replica, or Azure Monitor sums them). Nothing about a caller is kept, only
the route template (`/v1/packages/{package_id}`, never the id), the status class and the time. Latency is a histogram with fixed buckets, so memory is bounded
by the number of routes. A streamed answer (`/ask/stream`) is timed to the first byte, not to the end of the stream.
"""
from __future__ import annotations

import os
try:
    import resource   # not on Windows: the memory figure is then left out
except ImportError:   # pragma: no cover - exercised on Windows only
    resource = None
import sys
import threading
import time
from collections import Counter

BUCKETS = (0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0)
_lock = threading.Lock()
started = time.time()
inflight = 0
_routes: dict[tuple[str, str], dict] = {}


def template(request) -> str:
    """The route as the caller sent it with each path value put back as its name: /v1/packages/P1/SB-1 -> /v1/packages/{package_id}. The prefix
    (/v1 or none) stays, so the versioned and the old paths are counted apart; a path that matched no route is "unmatched"."""
    if request.scope.get("route") is None:
        return "unmatched"
    path = request.url.path
    for name, value in sorted(request.scope.get("path_params", {}).items(), key=lambda kv: -len(str(kv[1]))):
        before, found, after = path.rpartition(str(value))
        if found:
            path = f"{before}{{{name}}}{after}"
    return path


def begin() -> None:
    global inflight
    with _lock:
        inflight += 1


def end(method: str, template: str, status: int, seconds: float, record: bool = True) -> None:
    """One request finished. record=False only takes it out of the in-flight count (reading the metrics must not count itself)."""
    global inflight
    with _lock:
        inflight = max(0, inflight - 1)
        if not record:
            return
        r = _routes.setdefault((method, template), {"count": 0, "sum": 0.0, "buckets": [0] * (len(BUCKETS) + 1), "status": Counter()})
        r["count"] += 1
        r["sum"] += seconds
        r["status"][f"{status // 100}xx"] += 1
        r["buckets"][next((i for i, b in enumerate(BUCKETS) if seconds <= b), len(BUCKETS))] += 1


def _quantile(buckets: list[int], count: int, q: float) -> float | None:
    """The upper bound of the bucket holding the q-th request (an estimate: the real value is at or below it); None beyond the last bucket."""
    if not count:
        return None
    need, seen = q * count, 0
    for i, n in enumerate(buckets):
        seen += n
        if seen >= need:
            return BUCKETS[i] if i < len(BUCKETS) else None
    return None


def rss_mb() -> float | None:
    """Resident memory of this process in MB: /proc on Linux (the container), else the peak from getrusage (macOS reports bytes, Linux kilobytes)."""
    try:
        with open("/proc/self/status") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    return round(int(line.split()[1]) / 1024, 1)
    except OSError:
        pass
    if resource is None:
        return None
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(peak / (1024 * 1024 if sys.platform == "darwin" else 1024), 1)


def snapshot(own_request: bool = False) -> dict:
    """The numbers. own_request: the caller is itself a request in flight (reading the metrics); it is not counted as load."""
    from procintel.api import app as app_module
    from procintel.monitoring import cache
    with _lock:
        routes = []
        for (method, template), r in sorted(_routes.items()):
            routes.append({"method": method, "route": template, "count": r["count"], "status": dict(r["status"]),
                           "meanSeconds": round(r["sum"] / r["count"], 4), "p50Seconds": _quantile(r["buckets"], r["count"], 0.5),
                           "p95Seconds": _quantile(r["buckets"], r["count"], 0.95), "buckets": r["buckets"]})
        total = sum(r["count"] for r in _routes.values())
        errors = sum(r["status"].get("5xx", 0) for r in _routes.values())
        flying = max(0, inflight - (1 if own_request else 0))
    return {"release": app_module.API_RELEASE, "pid": os.getpid(), "uptimeSeconds": round(time.time() - started), "inFlight": flying,
            "requests": total, "serverErrors": errors, "rssMb": rss_mb(), "bucketsSeconds": list(BUCKETS),
            "viewsCache": {"hits": cache.hits, "misses": cache.misses, "entries": len(cache._store), "ttlSeconds": cache.ttl()},
            "routes": routes}


def prometheus(own_request: bool = False) -> str:
    """The same numbers in the Prometheus text format (one metric per line)."""
    s = snapshot(own_request)
    out = ["# TYPE procintel_up gauge", "procintel_up 1", "# TYPE procintel_uptime_seconds counter", f"procintel_uptime_seconds {s['uptimeSeconds']}",
           "# TYPE procintel_in_flight gauge", f"procintel_in_flight {s['inFlight']}", "# TYPE procintel_rss_megabytes gauge",
           f"procintel_rss_megabytes {s['rssMb'] or 0}", "# TYPE procintel_views_cache_hits counter", f"procintel_views_cache_hits {s['viewsCache']['hits']}",
           "# TYPE procintel_views_cache_misses counter", f"procintel_views_cache_misses {s['viewsCache']['misses']}",
           "# TYPE procintel_request_seconds histogram"]
    for r in s["routes"]:
        lab = f'method="{r["method"]}",route="{r["route"]}"'
        running = 0
        for b, n in zip(BUCKETS, r["buckets"]):
            running += n
            out.append(f'procintel_request_seconds_bucket{{{lab},le="{b}"}} {running}')
        out.append(f'procintel_request_seconds_bucket{{{lab},le="+Inf"}} {r["count"]}')
        out.append(f'procintel_request_seconds_sum{{{lab}}} {round(r["meanSeconds"] * r["count"], 4)}')
        out.append(f'procintel_request_seconds_count{{{lab}}} {r["count"]}')
        for klass, n in r["status"].items():
            out.append(f'procintel_requests_total{{{lab},status="{klass}"}} {n}')
    return "\n".join(out) + "\n"


def clear() -> None:
    global inflight
    with _lock:
        _routes.clear()
        inflight = 0
