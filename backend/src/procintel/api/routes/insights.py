"""Insights for the signed-in planner (procintel.insights): their watch-list and the alerts it produced, and
recommendations for a planned package."""
from __future__ import annotations

import time

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from procintel.api import security
from procintel.api.schemas import AssessRequest
from procintel.api.state import state
from procintel.auth import service
from procintel.insights import alerts, history, recommendations
from procintel.learning import feedback
from procintel.prediction.assess import assess as run_assess

router = APIRouter()
LOCAL = "local"   # the user when sign-in is off (PROCINTEL_AUTH=off): one shared watch-list


class Watch(BaseModel):
    watch: dict[str, list[str]] = Field(description="What to watch, by kind: region, country, sector, proc_group, method or project, each a list of values")


class Read(BaseModel):
    ids: list[str] | None = Field(default=None, description="The alert ids to mark read; leave out or send null to mark them all")


def _user(request: Request) -> str:
    user = getattr(request.state, "user", None)
    return user["username"] if user else LOCAL


@router.get("/insights/watch",
    summary="Show my watch-list",
    description="""Returns the caller's watch-list: what they want to hear about, as a map from kind to values.

Returns `watch` and `kinds` (`region`, `country`, `sector`, `proc_group`, `method`, `project`).

**Who:** planner (the bearer token works; it has its own list under `api-token`).

**Errors:** none expected.

Full guide: docs/api/insights.md""",
)
def get_watch(request: Request) -> dict:
    return {"watch": alerts.get_watch(_user(request)), "kinds": list(alerts.KINDS)}


@router.put("/insights/watch",
    summary="Replace my watch-list",
    description="""Replaces the caller's whole watch-list; kinds not sent come back empty.

Send `{"watch": {"country": ["KE"], "method": ["RFB"]}}`; returns the saved `watch` and `kinds`.

**Who:** planner (the bearer token works); each user changes only their own list.

**Errors:** 400 for an unknown watch kind.

Full guide: docs/api/insights.md""",
    responses={400: {"description": "Unknown watch kind."}},
)
def put_watch(req: Watch, request: Request) -> dict:
    try:
        return {"watch": alerts.set_watch(_user(request), req.watch), "kinds": list(alerts.KINDS)}
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.get("/insights/alerts",
    summary="List my alerts",
    description="""Lists the alerts the caller's watch-list produced, newest first.

Returns `alerts` and `unread` (the count of unread alerts); the list is empty when nothing is watched.

**Who:** planner (the bearer token works).

**Inputs:** `limit` is limited to 1 to 200.

**Errors:** none expected.

Full guide: docs/api/insights.md""",
)
def get_alerts(request: Request, limit: int = Query(50, description="The most alerts to return, 1 to 200 (clamped).")) -> dict:
    return alerts.recent(_user(request), max(1, min(limit, 200)))


@router.post("/insights/alerts/read",
    summary="Mark my alerts as read",
    description="""Marks alerts as read and returns the alerts list with the new `unread` count.

**Who:** planner (the bearer token works).

**Inputs:** `ids` lists the alerts to mark; leave it out or send `null` to mark all.

**Errors:** none expected.

Full guide: docs/api/insights.md""",
)
def post_read(req: Read, request: Request) -> dict:
    alerts.mark_read(_user(request), req.ids)
    return alerts.recent(_user(request))


@router.post("/insights/recommendations",
    summary="Get advice for a planned package",
    description="""Assesses a planned package, then offers method alternatives from the statistics and, for each flagged risk, what past projects did (cited).

Returns `recommendations` (`kind` `method` or `mitigation`, `title`, `text`, `citations`) and `meta` (`caveats`, `responseId`).

Slow: about 30 seconds, up to a minute; set a client timeout of at least 90 seconds. It uses the language model.

**Who:** planner (the bearer token works).

**Inputs:** the same body as the assess call; show `meta.caveats` with the advice.

**Errors:** 400 invalid request when a required field is missing.

Full guide: docs/api/insights.md""",
)
def post_recommendations(req: AssessRequest, request: Request) -> dict:
    """For the package on the Assess form: method alternatives from the statistics and, for its flagged risks, what
    past projects did (cited). Takes up to a minute (one answer per risk); logged so accept / dismiss feed back."""
    started = time.monotonic()
    s = state()
    body = req.model_dump()
    assessed = run_assess(s.retriever, s.bench, s.governance, body, s.timeline_model, s.region.get(body["countryCode"]),
                          s.country_name.get(body["countryCode"], ""), s.rebid, s.rebid_cost, s.amendments, s.wgi)
    labels = {m["code"]: m["label"] for m in s.options["methods"]}
    out = recommendations.for_package(s.retriever, s.bench, body, assessed["risks"], labels)
    feedback.log_response("recommend", body, out, user_id=service.pseudonym(security.user_of(request)),
                          duration_ms=round((time.monotonic() - started) * 1000))
    return out


@router.get("/insights/recommendations/history",
    summary="Show my past recommendations",
    description="""Lists the caller's past recommendations with what they decided, and counts over everyone's answers.

Returns `items` and `totals` (shown, accepted and dismissed, for `method` and `mitigation`).

**Who:** planner (the bearer token works).

**Inputs:** `limit` is limited to 1 to 200.

**Errors:** none expected.

Full guide: docs/api/insights.md""",
)
def get_history(request: Request, limit: int = Query(50, description="The most items to return, 1 to 200 (clamped).")) -> dict:
    """The planner's past recommendations with what they decided, and accept / dismiss counts over everyone's."""
    return history.past(service.pseudonym(security.user_of(request)), max(1, min(limit, 200)))


@router.get("/insights/trend",
    summary="Show award time by tender year",
    description="""Shows how long awards took, by tender year, for the kind of package on the form.

Returns `series` (`year`, `median_days`, `long_share`, `n`, `incomplete`), `scope` (what was actually used) and `minN`.

**Who:** planner (the bearer token works).

**Inputs:** `procGroup` is required; `methodCode` and `countryCode` narrow it. Read `scope`: a filter with too little data may not be applied. Years with `incomplete` or fewer than `minN` packages are not reliable.

**Errors:** 400 invalid request when `procGroup` is missing.

Full guide: docs/api/insights.md""",
)
def get_trend(
    procGroup: str = Query(..., description="Procurement group: `GO` goods, `CW` works, `CS` consulting services or `NC` non-consulting services."),
    methodCode: str | None = Query(None, description="Narrow to one procurement method, for example `RFB`."),
    countryCode: str | None = Query(None, description="Narrow to one country code, for example `KE`.")) -> dict:
    """Award time by tender year for the package on the form (procintel.insights.dashboard.award_trend)."""
    return state().dashboard.award_trend(procGroup, methodCode or None, countryCode or None)
