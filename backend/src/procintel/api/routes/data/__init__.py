"""The data layer for the admin Data page (procintel.datasource): every layer's live state, contract checks, syncs.

    GET  /data/overview                 every layer, its status, and the flow as nodes and edges
    POST /data/sources/{name}/check     check one data source against the serving contract now
    POST /data/sync                     queue a sync job: {"source": "parquet", "apply": false}; dry run unless apply
    GET  /data/syncs                    the latest sync runs
    GET  /data/intake                   the intake switch: on, who changed it, when, why, and the jobs it holds
    POST /data/intake                   {"on": false, "reason": "..."}: switch all data intake off (or back on)
    GET  /data/model                    the current data model: every table (kind, key, columns, rows) and every
                                        reference between tables with its orphans, measured on the source in use
    GET  /data/target                   PRISM at the end state (docs/data/target-architecture.yaml): every part with
                                        what exists today and what is missing
    PUT  /data/target                   {"version": "...", "nodes": [...], "edges": [...]}: the portal's edit mode
                                        saves the parts and arrows; refused if a check fails or the file changed
    GET  /data/openapi                  the backend's API description, for the portal's API page: admins only, so it
                                        works while PROCINTEL_DOCS=off hides /docs and /openapi.json from the public

The whole group needs the admin role (procintel.api.routes.ROUTERS); changing anything (check, sync) also needs an
admin session or an administrative client address, like the other admin actions.
"""
from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from procintel.api import access
from procintel.core import intake
from procintel.datasource import SOURCES, status, sync
from procintel.jobs import store as jobs_store

router = APIRouter()


class IntakeRequest(BaseModel):
    on: bool
    reason: str | None = None


class TargetEdit(BaseModel):
    version: str
    nodes: list[dict]
    edges: list[dict]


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
    if not intake.is_on():
        return JSONResponse({"error": intake.message("the sync")}, status_code=409)
    what = "apply" if req.apply else "dry run"
    jid = jobs_store.enqueue("sync", f"{what} from {req.source}, requested on the Data page",
                             {"source": req.source, "apply": req.apply})
    return {"queued": jid, "note": None if jid else "a sync is already waiting or running"}


@router.get("/data/intake")
def get_intake() -> dict:
    return status.intake_state()


@router.post("/data/intake")
def post_intake(req: IntakeRequest, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("switching data intake")
    user = getattr(request.state, "user", None)
    by = (user or {}).get("username") or (request.client.host if request.client else None) or "admin"
    intake.set_on(req.on, by, req.reason)
    return status.intake_state()


@router.get("/data/model")
def get_model() -> dict:
    from procintel import datasource
    from procintel.datamodel import schema
    src = datasource.get()
    try:
        return schema.describe(src)
    finally:
        src.close()


@router.get("/data/target")
def get_target() -> dict:
    from procintel.datamodel import target
    return target.describe()


@router.put("/data/target")
def put_target(req: TargetEdit, request: Request) -> dict:
    from procintel.datamodel import target
    if not access.is_admin(request):
        return access.refuse("editing the target architecture")
    user = getattr(request.state, "user", None)
    by = (user or {}).get("username") or (request.client.host if request.client else None) or "admin"
    try:
        return target.save(req.nodes, req.edges, req.version, by)
    except target.Conflict as e:
        return JSONResponse({"error": str(e)}, status_code=409)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.get("/data/openapi", include_in_schema=False)
def get_openapi(request: Request) -> dict:
    return request.app.openapi()


@router.get("/data/syncs")
def get_syncs(limit: int = 20) -> dict:
    return {"syncs": sync.history(min(max(limit, 1), 100))}
