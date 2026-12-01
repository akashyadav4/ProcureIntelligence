"""What this process has done, for the people who run it. Admin, or a scraper with its own token.

    GET /metrics                 JSON: requests and latency by route, in flight, memory, the views cache
    GET /metrics?format=prometheus   the same in the Prometheus text format

Each replica answers for itself. A monitoring system that cannot sign in as an admin sends `Authorization: Bearer <PROCINTEL_METRICS_TOKEN>`, which opens
only this endpoint (it is not a login: it carries no role anywhere else).
"""
from __future__ import annotations

import hmac
import os
from typing import Literal

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse, PlainTextResponse

from procintel.api import metrics, security
from procintel.auth import has_role

router = APIRouter(tags=["health"])
MIN_TOKEN = 24


def _allowed(request: Request) -> bool:
    expected = os.environ.get("PROCINTEL_METRICS_TOKEN", "").strip()
    scheme, _, supplied = request.headers.get("authorization", "").partition(" ")
    if len(expected) >= MIN_TOKEN and scheme.lower() == "bearer" and hmac.compare_digest(supplied.strip().encode(), expected.encode()):
        return True
    user = security.current_user(request)
    return bool(user and has_role(user["role"], "admin"))


@router.get("/metrics", summary="Show this server's metrics",
            description="""What this server process has done since it started: requests and their latency by route (the route template, never the id), requests in flight,
memory, and the hit rate of the short-lived cache the monitoring views use. Each replica answers for itself.

`format=json` (default) returns an object; `format=prometheus` returns the Prometheus text format for a scraper. Latency percentiles are estimates from fixed
buckets (the upper bound of the bucket); a streamed answer is timed to its first byte.

**Who:** admin, or a caller sending `Authorization: Bearer <PROCINTEL_METRICS_TOKEN>` (the setting, at least 24 characters, opens only this endpoint).
**Errors:** 401 not signed in and no valid metrics token; 403 signed in but not an admin.

Full guide: docs/api/health.md""",
            responses={401: {"description": "Not signed in and no valid metrics token"}, 403: {"description": "Signed in but not an admin"}})
def get_metrics(request: Request, format: Literal["json", "prometheus"] = Query("json", description="json, or prometheus for the Prometheus text format")):
    if not _allowed(request):
        return JSONResponse({"error": "sign in as an admin or send the metrics token"}, status_code=401 if security.current_user(request) is None else 403)
    return PlainTextResponse(metrics.prometheus(True), media_type="text/plain; version=0.0.4") if format == "prometheus" else metrics.snapshot(True)
