"""Plans and the four plan steps."""
from __future__ import annotations

from typing import Literal

from fastapi import Header, Query, Request, Response

from procintel.api.routes.workspace.base import Cursor, Limit, role, router as make, user
from procintel.workspace import export, plans, store
from procintel.workspace.models import ExportCreate, PlanCreate, PlanUpdate, SectionUpdate, SourceLinkCreate

router = make("workspace: plans")


def _plan(response: Response, record: dict) -> dict:
    response.headers["ETag"] = plans.etag(record["version"])
    return plans.view(record)


@router.get("/workspace/plans", summary="Plans", description="**Who:** planner.")
def list_plans(request: Request, view: Literal["mine", "shared", "all"] = "mine",
               status: Literal["in_progress", "in_review", "signed"] | None = None, q: str | None = Query(None, max_length=200),
               cursor: str | None = Cursor, limit: int = Limit):
    found = [] if view == "shared" else store.all_of("plan", user(request))
    found = [plans.brief(p) for p in found
             if (not status or p["status"] == status) and (not q or q.lower() in p["name"].lower())]
    return store.page(found, cursor, limit)


@router.post("/workspace/plans", status_code=201, summary="Start a plan", description="**Who:** planner.")
def add_plan(request: Request, response: Response, body: PlanCreate):
    return _plan(response, plans.create(user(request), role(request), body))


@router.get("/workspace/plans/{plan_id}", summary="One plan, with its ETag", description="**Who:** planner.")
def get_plan(request: Request, response: Response, plan_id: str):
    return _plan(response, store.get("plan", user(request), plan_id))


@router.patch("/workspace/plans/{plan_id}", summary="Edit a plan", description="**Who:** planner.")
def change_plan(request: Request, response: Response, plan_id: str, body: PlanUpdate, if_match: str = Header(...)):
    return _plan(response, plans.change(user(request), plan_id, if_match, body.model_dump(exclude_unset=True)))


@router.post("/workspace/plans/{plan_id}/export", status_code=202, summary="Export a plan", description="**Who:** planner.")
def export_plan(request: Request, plan_id: str, body: ExportCreate):
    return export.start(user(request), plan_id, body.format)


@router.get("/exports/{export_id}", summary="Check an export", description="**Who:** planner.")
def get_export(request: Request, export_id: str):
    return export.get(user(request), export_id)


@router.get("/exports/{export_id}/file", summary="Download an export", description="**Who:** planner.")
def get_export_file(request: Request, export_id: str):
    return Response(export.file(user(request), export_id), media_type=export.MEDIA,
                    headers={"Content-Disposition": 'attachment; filename="plan.docx"'})


@router.get("/workspace/plans/{plan_id}/lessons", summary="Step 1: lessons from similar projects", description="**Who:** planner.")
def lessons(request: Request, plan_id: str):
    return plans.lessons(user(request), plan_id)


@router.get("/workspace/plans/{plan_id}/market", summary="Step 1: suppliers and results by method", description="**Who:** planner.")
def market(request: Request, plan_id: str):
    return plans.market(user(request), plan_id)


@router.get("/workspace/plans/{plan_id}/sources", summary="Evidence added to a plan", description="**Who:** planner.")
def sources(request: Request, plan_id: str):
    return plans.sources(user(request), plan_id)


@router.post("/workspace/plans/{plan_id}/sources", status_code=201, summary="Add market evidence", description="**Who:** planner.")
def add_sources(request: Request, plan_id: str, body: SourceLinkCreate):
    return plans.add_sources(user(request), plan_id, body)


@router.get("/workspace/plans/{plan_id}/methods", summary="Step 2: procurement methods", description="**Who:** planner.")
def methods(request: Request, plan_id: str):
    return plans.methods(user(request), plan_id)


@router.get("/workspace/plans/{plan_id}/timeline", summary="Step 2: timeline against past procurements", description="**Who:** planner.")
def timeline(request: Request, plan_id: str):
    return plans.timeline(user(request), plan_id)


@router.get("/workspace/plans/{plan_id}/sections", summary="Step 3: draft text", description="**Who:** planner.")
def sections(request: Request, plan_id: str):
    return plans.sections(user(request), plan_id)


@router.patch("/workspace/plans/{plan_id}/sections/{section_id}", summary="Save draft text", description="**Who:** planner.")
def save_section(request: Request, response: Response, plan_id: str, section_id: str, body: SectionUpdate,
                 if_match: str = Header(...)):
    saved = plans.save_section(user(request), plan_id, section_id, if_match, body)
    response.headers["ETag"] = saved["etag"]
    return saved


@router.post("/workspace/plans/{plan_id}/sections/{section_id}/draft-check", status_code=202, summary="Step 3: check a section", description="**Who:** planner.")
def draft_check(request: Request, plan_id: str, section_id: str):
    return plans.check(user(request), plan_id, "draft", section_id)


@router.get("/workspace/plans/{plan_id}/sections/{section_id}/suggestions", summary="Step 3: suggested wording", description="**Who:** planner.")
def suggestions(request: Request, plan_id: str, section_id: str):
    return plans.suggestions(user(request), plan_id, section_id)


@router.get("/workspace/plans/{plan_id}/risks", summary="Step 4: risk score", description="**Who:** planner.")
def risks(request: Request, plan_id: str):
    return plans.risks(user(request), plan_id)


@router.post("/workspace/plans/{plan_id}/plan-check", status_code=202, summary="Step 4: check the plan", description="**Who:** planner.")
def plan_check(request: Request, plan_id: str):
    return plans.check(user(request), plan_id, "plan")


@router.get("/workspace/plans/{plan_id}/checks/{check_id}", summary="A check result", description="**Who:** planner.")
def get_check(request: Request, plan_id: str, check_id: str):
    return plans.get_check(user(request), plan_id, check_id)


@router.get("/experts", summary="Colleagues with experience", description="**Who:** planner.")
def experts(request: Request, plan_id: str):
    return plans.experts(user(request), plan_id)
