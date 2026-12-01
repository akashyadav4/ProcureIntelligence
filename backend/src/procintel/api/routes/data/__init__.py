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

from typing import Annotated

from fastapi import APIRouter, Path, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from procintel.api import access
from procintel.core import intake
from procintel.datasource import SOURCES, status, sync
from procintel.jobs import store as jobs_store

router = APIRouter()


class IntakeRequest(BaseModel):
    on: bool = Field(description="false switches all data intake off; true switches it back on")
    reason: str | None = Field(default=None, description="Why, shown to everyone who hits the switch")


class TargetEdit(BaseModel):
    version: str = Field(description="The version you read with GET /data/target; the save is refused if the file changed since")
    nodes: list[dict] = Field(description="Every part of the architecture, as GET /data/target returns them")
    edges: list[dict] = Field(description="Every arrow between parts, as GET /data/target returns them")


class SyncRequest(BaseModel):
    source: str = Field(description="The data source to sync from, e.g. parquet (see GET /data/overview for the configured ones)")
    apply: bool = Field(default=False, description="false: a dry run that only reports; true: apply the changes")


@router.get(
    "/data/overview",
    summary="Show every data layer and its state",
    description="""Shows every data layer and its live state, and how data flows between them.

Returns `selectedSource`, the serving `contract` (tables and columns), `sources` with their last check, `serving`,
`vectorStore`, recent `syncs`, `refresh`, `connectors`, `jobs`, `intake` and `coverage`, plus the flow as nodes and edges.
Reads only; nothing is changed.

**Who:** admin.

Full guide: docs/api/data.md""",
)
def get_overview() -> dict:
    return status.overview()


@router.post(
    "/data/sources/{name}/check",
    summary="Check one data source against its contract",
    description="""Checks one data source now against the serving contract (the tables and columns the app needs) and returns the result.

Returns the check report: `ok`, what failed, the data's `asOf` date, `tables` found, `checkedAt` and `seconds`.
**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).
`name` is a data source name, for example `parquet`.

**Errors:** 403 not allowed (not an admin session or administrative client); 404 unknown data source.

Full guide: docs/api/data.md""",
    responses={
        403: {"description": "Not an admin session or an administrative client address."},
        404: {"description": "Unknown data source name."},
    },
)
def post_check(name: Annotated[str, Path(description="Data source to check, for example parquet.")], request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("checking a data source")
    if name not in SOURCES:
        return JSONResponse({"error": f"unknown data source {name!r}"}, status_code=404)
    return status.check_source(name)


@router.post(
    "/data/sync",
    summary="Queue a data sync job",
    description="""Queues a background job that copies data from one source into the app. By default it is a dry run that changes nothing.

Send `source` (a data source name) and `apply` (false = dry run and report, true = really apply). Returns `queued` (the job id)
and `note`; `queued` is null when a sync is already waiting or running.
**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

**Errors:** 403 not allowed; 404 unknown data source; 409 data intake is switched off.

Full guide: docs/api/data.md""",
    responses={
        403: {"description": "Not an admin session or an administrative client address."},
        404: {"description": "Unknown data source name."},
        409: {"description": "Data intake is switched off, so no sync can be queued."},
    },
)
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


@router.get(
    "/data/intake",
    summary="Show whether data intake is on",
    description="""Shows the intake switch: whether new data is being taken in.

Returns whether intake is on, who last changed it, when, the reason given, and the jobs it is holding back.
Reads only; nothing is changed.

**Who:** admin.

Full guide: docs/api/data.md""",
)
def get_intake() -> dict:
    return status.intake_state()


@router.post(
    "/data/intake",
    summary="Switch data intake on or off",
    description="""Switches all data intake off, or back on. While it is off, syncs and other intake jobs are held.

Send `on` (true or false) and an optional `reason`. Returns the new intake state (see GET /data/intake). Switching on before a full
build has finished also queues the full data build; its job id is `firstBuildJob` (null when nothing was queued).
**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

**Errors:** 403 not allowed.

Full guide: docs/api/data.md""",
    responses={403: {"description": "Not an admin session or an administrative client address."}},
)
def post_intake(req: IntakeRequest, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("switching data intake")
    user = getattr(request.state, "user", None)
    by = (user or {}).get("username") or (request.client.host if request.client else None) or "admin"
    was_on = intake.is_on()
    intake.set_on(req.on, by, req.reason)
    out = status.intake_state()
    if req.on and not was_on:   # switched on before any build finished: the full build starts now
        out["firstBuildJob"] = intake.first_build(by)
    return out


@router.get(
    "/data/model",
    summary="Show the data model and its references",
    description="""Shows the current data model, measured on the data source in use.

Returns every table (kind, key, columns, row count) and every reference between tables with its orphans
(rows pointing at something that is missing).
Reads only; nothing is changed.

**Who:** admin.

Full guide: docs/api/data.md""",
)
def get_model() -> dict:
    from procintel import datasource
    from procintel.datamodel import schema
    src = datasource.get()
    try:
        return schema.describe(src)
    finally:
        src.close()


@router.get(
    "/data/target",
    summary="Show the target architecture",
    description="""Shows PRISM at its end state, from docs/data/target-architecture.yaml.

Returns every part (node) and arrow (edge), with what exists today and what is still missing.
Reads only; nothing is changed.

**Who:** admin.

Full guide: docs/api/data.md""",
)
def get_target() -> dict:
    from procintel.datamodel import target
    return target.describe()


@router.put(
    "/data/target",
    summary="Save the target architecture",
    description="""Saves the parts and arrows edited in the portal's edit mode as the target architecture.

Send `version` (the version you loaded, to detect a clash), `nodes` and `edges`. Returns the saved target.
**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

**Errors:** 400 the parts or arrows fail a check; 403 not allowed; 409 the file changed since you loaded it.

Full guide: docs/api/data.md""",
    responses={
        400: {"description": "The parts or arrows fail a check."},
        403: {"description": "Not an admin session or an administrative client address."},
        409: {"description": "The target file changed since it was loaded; reload and edit again."},
    },
)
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


@router.get(
    "/data/openapi",
    include_in_schema=False,
    summary="Show the API description",
    description="""Returns the backend's OpenAPI description for the portal's API page.

Admins only, so it works while PROCINTEL_DOCS=off hides /docs and /openapi.json from the public.

**Who:** admin.

Full guide: docs/api/data.md""",
)
def get_openapi(request: Request) -> dict:
    return request.app.openapi()


@router.get(
    "/data/syncs",
    summary="List the latest data sync runs",
    description="""Lists the most recent sync runs, newest first.

Returns `syncs`, each with `source`, `mode` (dry-run or apply), `status`, `started_at`/`finished_at`, `steps` and `error`.
`limit` is clamped to 1 to 100.
Reads only; nothing is changed.

**Who:** admin.

Full guide: docs/api/data.md""",
)
def get_syncs(limit: Annotated[int, Query(description="How many runs to return, newest first (1 to 100; others are clamped).")] = 20) -> dict:
    return {"syncs": sync.history(min(max(limit, 1), 100))}
