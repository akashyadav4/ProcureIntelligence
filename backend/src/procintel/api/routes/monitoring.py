"""Monitoring of ongoing work (procintel.monitoring): projects and packages with their status and live forecasts for
planners; the status parameters with their dry run for admins (per route)."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from procintel.api import access, security
from procintel.insights import alerts
from procintel.monitoring import status, status_rules, views

router = APIRouter()
admin = [Depends(security.require("admin"))]


class Described(BaseModel):
    procGroup: str = Field(description="GO goods, CW civil works, CS consulting services or NC non-consulting services")
    methodCode: str | None = Field(default=None, description="Procurement method code, e.g. RFB; leave out to compare against the whole group")
    tenderStart: date | None = Field(default=None, description="When the tender opens or opened (YYYY-MM-DD)")
    awardDate: date | None = Field(default=None, description="The award date, if already awarded (YYYY-MM-DD)")
    contractDurationDays: int | None = Field(default=None, description="The contract's stated duration in days, if known")
    reissued: bool = Field(default=False, description="true if the package is a re-tender of an earlier one")
    closingDate: date | None = Field(default=None, description="The project's closing date (YYYY-MM-DD), if known")


@router.get("/monitoring/projects",
    summary="List projects with active procurement",
    description="""Lists every project that has active procurement packages, with its package counts.

Each project has `projectId`, `name`, `countryCode`, `projectStatus`, `closingDate`, `packages` (counts by status), `bidding`, `packagesWithWarnings` and `isr`.

**Who:** planner (the bearer token works).

**Inputs:** `scope` is `ongoing` (all projects with active packages) or `watched` (only the caller's watch-list).

**Errors:** none expected.

Full guide: docs/api/monitoring.md""",
)
def get_projects(request: Request, scope: str = Query(
        "ongoing", description="`ongoing` lists every project with active packages; `watched` only the caller's watch-list.")) -> dict:
    """scope ongoing: every project with active packages; watched: the projects on the caller's watch-list."""
    only = None
    if scope == "watched":
        user = getattr(request.state, "user", None)
        only = alerts.get_watch(user["username"] if user else "local")["project"]
    return {"projects": views.projects(only), "scope": scope}


@router.get("/freshness",
    summary="Check when each source was last read",
    description="""Shows when each data source was last read without an error, how often it is read, and whether it is late.

Returns `sources`, each with `entity`, `label`, `lastRead` (UTC), `hoursAgo`, `everyHours` and `late` (true when overdue).

**Who:** planner (the bearer token works).

**Errors:** none expected.

Full guide: docs/api/monitoring.md""",
)
def get_freshness() -> dict:
    """When each source was last read without an error, how often it is read, and whether it is late."""
    from procintel.pipeline import freshness
    return {"sources": freshness.sources()}


@router.get("/monitoring/map",
    summary="Map the projects with active procurement",
    description="""Returns the same projects as the project list, with the one place that stands for each on a map: the most precise the project has (a populated place or region from the World Bank IATI files, else the country's capital).

Returns `points` (`projectId`, `name`, `countryCode`, `active`, `warnings`, `places`, a list of at most one place with `level`, `place`, `lat`, `lon`, `source` and `count`), `unplaced` (projects with no place) and `scope`.

**Who:** planner (the bearer token works).

**Inputs:** `scope` is `ongoing` or `watched`, as in the project list.

**Errors:** none expected.

Full guide: docs/api/monitoring.md""",
)
def get_map(request: Request, scope: str = Query(
        "ongoing", description="`ongoing` maps every project with active packages; `watched` only the caller's watch-list.")) -> dict:
    """The projects of get_projects with their places for the map (one place per project: see procintel.monitoring.places.best)."""
    from procintel.monitoring import places
    rows = get_projects(request, scope)["projects"]
    where = places.of_projects([p["projectId"] for p in rows])
    points = [{"projectId": p["projectId"], "name": p["name"], "countryCode": p["countryCode"],
               "active": p["packages"]["active"], "warnings": p["packagesWithWarnings"],
               "places": [b] if (b := places.best(where.get(p["projectId"], []))) else []}
              for p in rows]
    return {"points": points, "unplaced": [p["projectId"] for p in points if not p["places"]], "scope": scope}


@router.get("/monitoring/projects/{project_id}",
    summary="Show one project with its packages",
    description="""Returns one project with its package counts and `packageList`: every package with its status and forecast.

The call can take several seconds.

**Who:** planner (the bearer token works).

**Inputs:** `project_id` is the project id, for example `P181295`.

**Errors:** 404 when the project has no packages (a project with no procurement is not listed here).

Full guide: docs/api/monitoring.md""",
    responses={404: {"description": "No such project (or it has no packages)."}},
)
def get_project(project_id: str = Path(..., description="The project id, for example `P181295`.")) -> dict:
    p = views.project(project_id)
    return p if p else JSONResponse({"error": "no such project"}, status_code=404)


@router.get("/monitoring/package",
    summary="Show one package with its forecast",
    description="""Returns one package: its status, the reason for that status, dates and a live `forecast` (stages, warnings, caveats, expected award and contract end).

Package ids contain slashes, so the id is a query parameter (URL-encode it).

**Who:** planner (the bearer token works).

**Inputs:** `id` is the package id, for example `P181295/SB-HCC-458890-CS-CDS`.

**Errors:** 404 for an unknown package id.

Full guide: docs/api/monitoring.md""",
    responses={404: {"description": "No such package."}},
)
def get_package(id: str = Query(
        ..., description="The package id, for example `P181295/SB-HCC-458890-CS-CDS`. It contains slashes, so URL-encode it.")) -> dict:   # package ids contain slashes: a query parameter
    p = views.package(id)
    return p if p else JSONResponse({"error": "no such package"}, status_code=404)


@router.post("/monitoring/forecast",
    summary="Forecast a package you describe",
    description="""Forecasts the stages, award date and contract end of a package you describe that is **under way or already started** (it need not be in the data).

**Not for a package that has not started:** with a `tenderStart` in the future the numbers are meaningless (the elapsed time is negative). For a package still being planned use `POST /v1/timeline-predictions`.

Returns `stages`, `warnings`, `caveats`, `award` (median and 90th percentile days and dates, chance within 30 or 90 days) and `contractEnd`.

**Who:** planner (the bearer token works).

**Inputs:** `procGroup` is required; dates are `YYYY-MM-DD`; `methodCode`, `contractDurationDays`, `reissued` and `closingDate` refine the estimate.

**Errors:** 400 invalid request, for example when `procGroup` is missing.

Full guide: docs/api/monitoring.md""",
    responses={400: {"description": "Invalid request, for example `procGroup` is missing."}},
)
def post_forecast(req: Described) -> dict:
    return views.describe({"proc_group": req.procGroup, "method_code": req.methodCode,
                           "tender_start": req.tenderStart.isoformat() if req.tenderStart else None,
                           "award_date": req.awardDate.isoformat() if req.awardDate else None,
                           "contract_duration_days": req.contractDurationDays, "reissued": req.reissued,
                           "closing_date": req.closingDate.isoformat() if req.closingDate else None})


@router.get("/monitoring/status-rules", dependencies=admin,
    summary="Show the package status rules",
    description="""Shows the rules that decide each package's status (active, finished, replaced, stale).

Returns `rules` (active values), `defaults`, `customised` (whether they were changed) and `counts` (packages per status now).

**Who:** admin.

**Errors:** 403 when the caller is not an admin.

Full guide: docs/api/monitoring.md""",
    responses={403: {"description": "This needs the admin role."}},
)
def get_rules() -> dict:
    return {"rules": status_rules.active(), "defaults": status_rules.DEFAULTS, "customised": status_rules.customised(),
            "counts": status.counts(status.classify(status.frame()))}


@router.post("/monitoring/status-rules/dry-run", dependencies=admin,
    summary="Preview a change to the status rules",
    description="""Shows what the package status counts would be under changed rules, without saving anything.

Send only the parameters to change, for example `{"stale_max_days": 365}`; they are applied on top of the active rules.

**Who:** admin.

**Errors:** 400 `{"error": "..."}` for an invalid change; 403 when the caller is not an admin.

Full guide: docs/api/monitoring.md""",
    responses={400: {"description": "The change is not valid."}, 403: {"description": "This needs the admin role."}},
)
def post_dry_run(change: dict) -> dict:
    if errors := status_rules.validate(status_rules.active() | change):
        return JSONResponse({"error": "; ".join(errors)}, status_code=400)
    return status.dry_run(status.frame(), status_rules.active() | change)


@router.put("/monitoring/status-rules", dependencies=admin,
    summary="Change the package status rules",
    description="""Saves a change to the status rules and returns the rules as the read call does.

Send only the parameters to change (same body as the preview).

**Who:** admin, from a signed-in admin or a client address listed in `PROCINTEL_ADMIN_CLIENTS`.

**Errors:** 400 for an invalid change; 403 when the caller is not an admin or the client address is not an administrative client.

Full guide: docs/api/monitoring.md""",
    responses={400: {"description": "The change is not valid."}, 403: {"description": "Not an admin, or not an administrative client."}},
)
def put_rules(change: dict, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("changing the status rules")
    try:
        status_rules.save(status_rules.active() | change)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return get_rules()
