"""Briefs, reviews and sign-off."""
from __future__ import annotations

from typing import Literal

from fastapi import Header, Request, Response
from pydantic import BaseModel

from procintel.api.routes.workspace.base import router as make_router, user
from procintel.workspace import briefs
from procintel.workspace.models import ExportCreate, Long, Ref

router = make_router("Briefs and sign-off")


class BriefCreate(BaseModel):
    plan_id: Ref


class ReviewCreate(BaseModel):
    reviewer_id: Ref
    message: Long | None = None


class ReviewDecision(BaseModel):
    status: Literal["approved", "changes_requested"]
    comment: Long | None = None


def _tagged(response: Response, found: tuple[dict, str]) -> dict:
    response.headers["ETag"] = found[1]
    return found[0]


@router.post("/briefs", status_code=201, summary="Create a brief from a plan", description="**Who:** planner.")
def create(request: Request, response: Response, body: BriefCreate):
    return _tagged(response, briefs.create(user(request), body.plan_id))


@router.get("/briefs/{brief_id}", summary="A brief", description="**Who:** planner.")
def get(request: Request, response: Response, brief_id: str, version: int | None = None):
    return _tagged(response, briefs.view(user(request), brief_id, version))


@router.get("/briefs/{brief_id}/reviews", summary="Reviewers and their status", description="**Who:** planner.")
def reviews(request: Request, brief_id: str):
    return briefs.reviews(user(request), brief_id)


@router.post("/briefs/{brief_id}/reviews", status_code=201, summary="Request a review", description="**Who:** planner.")
def request_review(request: Request, brief_id: str, body: ReviewCreate):
    return briefs.request_review(user(request), brief_id, body.reviewer_id, body.message)


@router.patch("/briefs/{brief_id}/reviews/{review_id}", summary="Approve or ask for changes",
              description="**Who:** planner, the named reviewer.")
def respond(request: Request, brief_id: str, review_id: str, body: ReviewDecision):
    return briefs.respond(user(request), brief_id, review_id, body.status, body.comment)


@router.post("/briefs/{brief_id}/sign-off", summary="Sign off a brief", description="**Who:** planner.")
def sign_off(request: Request, response: Response, brief_id: str, if_match: str = Header(...)):
    return _tagged(response, briefs.sign(user(request), brief_id, if_match))


@router.post("/briefs/{brief_id}/export", status_code=202, summary="Export a brief", description="**Who:** planner.")
def export_brief(request: Request, brief_id: str, body: ExportCreate):
    return briefs.start_export(user(request), brief_id, body.format)


@router.post("/briefs/{brief_id}/versions", status_code=201, summary="Start a new version", description="**Who:** planner.")
def new_version(request: Request, response: Response, brief_id: str):
    return _tagged(response, briefs.new_version(user(request), brief_id))
