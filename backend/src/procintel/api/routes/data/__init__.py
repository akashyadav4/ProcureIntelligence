"""The data layer for the admin Data page (procintel.datasource): every layer's live state, contract checks, syncs.

    GET  /data/overview                 every layer, its status, and the flow as nodes and edges
    POST /data/sources/{name}/check     check one data source against the serving contract now
    POST /data/sync                     queue a sync job: {"source": "parquet", "apply": false}; dry run unless apply
    GET  /data/syncs                    the latest sync runs

The whole group needs the admin role (procintel.api.routes.ROUTERS); changing anything (check, sync) also needs an
admin session or an administrative client address, like the other admin actions.
"""
from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from procintel.api import access
from procintel.datasource import SOURCES, status, sync
from procintel.jobs import store as jobs_store

router = APIRouter()


class SyncRequest(BaseModel):
    source: str
    apply: bool = False


@router.get("/data/overview")
def get_overview() -> dict:
    return status.overview()


@router.post("/data/sources/{name}/check")
def post_check(name: str, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("checking a data source")
    if name not in SOURCES:
        return JSONResponse({"error": f"unknown data source {name!r}"}, status_code=404)
    return status.check_source(name)


@router.post("/data/sync")
def post_sync(req: SyncRequest, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("starting a sync")
    if req.source not in SOURCES:
        return JSONResponse({"error": f"unknown data source {req.source!r}"}, status_code=404)
    what = "apply" if req.apply else "dry run"
    jid = jobs_store.enqueue("sync", f"{what} from {req.source}, requested on the Data page",
                             {"source": req.source, "apply": req.apply})
    return {"queued": jid, "note": None if jid else "a sync is already waiting or running"}


@router.get("/data/syncs")
def get_syncs(limit: int = 20) -> dict:
    return {"syncs": sync.history(min(max(limit, 1), 100))}
