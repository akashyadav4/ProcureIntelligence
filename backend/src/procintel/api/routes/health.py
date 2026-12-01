"""Liveness check."""
from __future__ import annotations

from fastapi import APIRouter


router = APIRouter()


@router.get(
    "/health",
    summary="Check the server is up",
    description="""Liveness check: returns `{"ok": true}` while the server process is up and answering.
It does not check the data, the models or any source; use it for container or load-balancer health checks.
**Who:** open.
**Errors:** none (no answer at all means the server is down).

Full guide: docs/api/health.md""",
)
def health() -> dict:
    return {"ok": True}
