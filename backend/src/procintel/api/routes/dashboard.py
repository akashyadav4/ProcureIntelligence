"""The home dashboard: headline numbers, worst-to-best rankings, trends, heat map, problem mix and the records behind
every number (procintel.insights.dashboard); what changed recently (procintel.insights.recent)."""
from __future__ import annotations

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from procintel.api.state import state
from procintel.insights import dashboard, recent

router = APIRouter()


def _refuse(e: Exception) -> JSONResponse:
    return JSONResponse({"error": str(e).strip("'")}, status_code=400)


@router.get("/dashboard",
    summary="Get the home dashboard numbers",
    description="""Returns everything the home page needs in one call.

Fields: `summary` (headline totals), `measures` (what can be ranked), `groups`, `trends` (award time and problems by year), `problemMix` and `fewProjects`.

**Who:** planner (the bearer token works).

**Notes:** show a measure's `note` with it; years after `trends.completeUntil` are incomplete.

**Errors:** none expected.

Full guide: docs/api/dashboard.md""",
)
def get_dashboard() -> dict:
    d = state().dashboard
    return {"summary": d.summary(), "measures": dashboard.measures(), "groups": dashboard.GROUPS,
            "trends": d.trends(), "problemMix": d.problem_mix(), "fewProjects": dashboard.FEW_PROJECTS}


@router.get("/dashboard/ranking",
    summary="Rank countries, sectors or methods by a measure",
    description="""Ranks the groups of one measure from worst to best; rows flagged `few` (too few projects) come last.

Returns `measure`, `group`, `groupLabel` and `rows` (`key`, `value`, `n`, `projects`, `label`, `few`).

**Who:** planner (the bearer token works).

**Inputs:** `measure` is a key from the dashboard's `measures`; `group` must be one that measure supports.

**Errors:** 400 for an unknown measure or group, or a pairing the measure does not support.

Full guide: docs/api/dashboard.md""",
    responses={400: {"description": "Unknown measure or group, or a pairing the measure does not support."}},
)
def get_ranking(
    measure: str = Query("delay", description="The measure to rank: a `key` from the dashboard's `measures`, for example `delay`."),
    group: str = Query("country", description="How to group: `country`, `sector` or `method`; each measure supports only some.")) -> dict:
    try:
        return state().dashboard.ranking(measure, group)
    except (KeyError, ValueError) as e:
        return _refuse(e)


@router.get("/dashboard/heatmap",
    summary="Show a country by method heat map",
    description="""Returns a heat map of one package measure across countries and procurement methods.

Returns `measure`, `minN` and `cells` (`country`, `countryLabel`, `method`, `value`, `n`).

**Who:** planner (the bearer token works).

**Inputs:** `measure` must be a package measure (`delay` or `long_share`); `min_n` hides cells built on fewer packages.

**Errors:** 400 for an unknown measure or one that is not a package measure.

Full guide: docs/api/dashboard.md""",
    responses={400: {"description": "Unknown measure, or not a package measure."}},
)
def get_heatmap(
    measure: str = Query("delay", description="A package measure: `delay` (award time) or `long_share` (share of long awards)."),
    min_n: int = Query(5, description="Hide cells based on fewer packages than this.")) -> dict:
    try:
        return state().dashboard.heatmap(measure, min_n)
    except (KeyError, ValueError) as e:
        return _refuse(e)


@router.get("/dashboard/records",
    summary="List the records behind a ranking row",
    description="""Lists the packages or projects behind one number of a ranking, at most 200.

Returns `kind` (`packages` or `projects`) and `records`; package records carry `packageId`, `projectId`, `method`, `description`, `days`, `tenderStart` and `url`.

**Who:** planner (the bearer token works).

**Inputs:** `group` and `key` come from a ranking row (for example `country` and `MA`); `method` narrows to one procurement method.

**Errors:** 400 for an unknown group, key or measure; 400 invalid request when `group` or `key` is missing.

Full guide: docs/api/dashboard.md""",
    responses={400: {"description": "Unknown group, key or measure."}},
)
def get_records(
    group: str = Query(..., description="The grouping of the ranking row: `country`, `sector` or `method`."),
    key: str = Query(..., description="The row's `key` from the ranking, for example `MA`."),
    measure: str = Query("delay", description="The measure the ranking used, for example `delay`."),
    method: str | None = Query(None, description="Only records of this procurement method, for example `RFB`.")) -> dict:
    try:
        return state().dashboard.records(group, key, measure, method)
    except (KeyError, ValueError) as e:
        return _refuse(e)


@router.get("/dashboard/recent",
    summary="Show what changed in the data lately",
    description="""Summarises recent changes in the data, one item per kind of change.

Returns `days`, `since`, `items` (`type`, `label`, `count`, `last`, `examples`) and `total`.

**Who:** planner (the bearer token works).

**Inputs:** `days` is limited to 1 to 90; a value outside that is clamped, not refused.

**Errors:** none expected.

Full guide: docs/api/dashboard.md""",
)
def get_recent(days: int = Query(recent.DAYS, description="How many days back to look, 1 to 90 (clamped).")) -> dict:
    return recent.recent(max(1, min(days, 90)))
