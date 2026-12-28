"""Workspace home, risk, recommended actions and comparisons."""
from __future__ import annotations

from typing import Literal

from fastapi import Request

from procintel.api.routes.workspace.base import Cursor, Limit, router as make, user
from procintel.workspace import store, views
from procintel.workspace.models import ComparisonCreate, RecommendationUpdate

router = make("workspace: home and projects")


@router.get("/workspace", summary="Everything on the workspace home", description="**Who:** planner.")
def home(request: Request):
    return views.home(user(request))


@router.get("/risk", summary="Risk scores for projects and plans", description="**Who:** planner.")
def risk(scope: Literal["mine", "all"] = "mine", cursor: str | None = Cursor, limit: int = Limit):
    return views.risks()


@router.get("/workspace/recommendations", summary="Recommended actions", description="**Who:** planner.")
def recommendations(status: Literal["open", "done", "dismissed"] | None = None, cursor: str | None = Cursor, limit: int = Limit):
    return views.recommendations()


@router.get("/workspace/recommendations/{recommendation_id}", summary="One recommended action", description="**Who:** planner.")
def recommendation(recommendation_id: str):
    raise views.no_recommendation()


@router.patch("/workspace/recommendations/{recommendation_id}", summary="Mark a recommended action", description="**Who:** planner.")
def mark_recommendation(recommendation_id: str, body: RecommendationUpdate):
    raise views.no_recommendation()


@router.get("/workspace/comparisons", summary="Saved comparisons", description="**Who:** planner.")
def comparisons(request: Request, cursor: str | None = Cursor, limit: int = Limit):
    return store.page(store.all_of("comparison", user(request)), cursor, limit)


@router.post("/workspace/comparisons", status_code=201, summary="Compare plans, suppliers, projects or methods", description="**Who:** planner.")
def add_comparison(request: Request, body: ComparisonCreate):
    return views.compare(user(request), body)


@router.get("/workspace/comparisons/{comparison_id}", summary="One comparison", description="**Who:** planner.")
def comparison(request: Request, comparison_id: str):
    return store.get("comparison", user(request), comparison_id)
