"""Planned-package assessment and the form options."""
from __future__ import annotations

import time

from fastapi import APIRouter, Request

from procintel.api import security
from procintel.api.schemas import AssessRequest, AssessResponse, GoalRequest, Options
from procintel.api.state import state
from procintel.auth import service
from procintel.learning import feedback
from procintel.prediction import goal, predict, stages
from procintel.prediction.assess import assess as run_assess

router = APIRouter()


def project_facts(project_id: str | None) -> dict | None:
    """Approval date and size of a tracked project, for the model's project variant."""
    if not project_id:
        return None
    from procintel.core import db
    con = db.connect(read_only=True)
    try:
        r = con.execute("SELECT board_approval::VARCHAR, commitment_usd FROM projects WHERE project_id = ?", [project_id]).fetchone()
    finally:
        con.close()
    return {"board_approval": str(r[0]), "commitment_usd": r[1]} if r and r[0] is not None else None


@router.get(
    "/options",
    response_model=Options,
    summary="List the values the forms offer",
    description="""List the choices the assessment and planning forms offer: countries, procurement groups, methods and sectors.
Use these codes in `/assess` and `/assess/goal`.
**Who:** planner.
**Errors:** 401 not signed in.

Full guide: docs/api/assess.md""",
    responses={401: {"description": "Not signed in"}},
)
def get_options() -> dict:
    return state().options


def assessment(body: dict) -> dict:
    """The full assessment of a package (the /assess response without its log entry); also the chat's assess tool."""
    s = state()
    body["project"] = project_facts(body.get("projectId"))
    out = run_assess(s.retriever, s.bench, s.governance, body, s.timeline_model, s.region.get(body["countryCode"]),
                     s.country_name.get(body["countryCode"], ""), s.rebid, s.rebid_cost, s.amendments, s.wgi)
    s.flag_evidence.attach(out["risks"], body, s.bench, out["timeline"], out["governance"], out["wgi"])
    out["stages"] = stages.for_package(s.stage_stats, body["procGroup"], body["methodCode"])
    stages.place_risks(out["risks"])
    try:
        out["similarPackages"] = s.similar.search(body.get("description") or "", body["procGroup"])
    except Exception:  # embedding server down: the assessment stands without this section
        out["similarPackages"] = []
    return out


@router.post(
    "/assess",
    response_model=AssessResponse,
    summary="Assess one planned package",
    description="""Assess a planned procurement package: forecast timeline, risks, governance and country indicators, procurement stages, similar past packages.
`countryCode`, `procGroup` and `methodCode` are required; `estimatedValueUsd`, `sector`, `description`, `tenderReference` and `projectId` sharpen the answer.
`withPrecedents` (default true) adds past-experience passages, which takes about 15 seconds; set false for a fast answer.
**Who:** planner.
**Errors:** 400 invalid request; 401 not signed in.

Full guide: docs/api/assess.md""",
    responses={400: {"description": "Invalid request, for example a missing required field"},
               401: {"description": "Not signed in"}},
)
def post_assess(req: AssessRequest, request: Request) -> dict:
    started = time.monotonic()
    body = req.model_dump()
    out = assessment(body)
    feedback.log_response("assess", body, out, user_id=service.pseudonym(security.user_of(request)),
                          duration_ms=round((time.monotonic() - started) * 1000))
    return out


@router.post(
    "/assess/goal",
    summary="Find set-ups that met a target time",
    description="""Given a package and a target award time in days (`targetDays`), list the set-ups (such as method and lot count, up to `maxLots`) that met that target most often in past procurements.
Returns the matching set-ups.
**Who:** planner.
**Errors:** 400 invalid request; 401 not signed in.

Full guide: docs/api/assess.md""",
    responses={400: {"description": "Invalid request"}, 401: {"description": "Not signed in"}},
)
def post_goal(req: GoalRequest) -> dict:
    """Set-ups that met a target award time most often in the past (procintel.prediction.goal)."""
    s = state()
    body = req.model_dump()
    body["project"] = project_facts(body.get("projectId"))
    if s.goal_history is None:
        s.goal_history = predict.load_frame(predict.DB_PATH)
    labels = {m["code"]: m["label"] for m in s.options["methods"]}
    return goal.options(s.goal_history, body, body["targetDays"], s.region.get(body["countryCode"]),
                        s.governance.get(body["countryCode"], []), s.timeline_model, labels, body["maxLots"])
