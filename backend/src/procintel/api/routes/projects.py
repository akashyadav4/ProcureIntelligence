"""Projects, read from gold.project_profile."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Path, Query, Request
from fastapi.responses import JSONResponse

from procintel.api import security
from procintel.projects import catalog
from procintel.projects.schemas import Project, ProjectList
from procintel.workspace import facts, store
from procintel.workspace.errors import Problem

router = APIRouter(tags=["projects"])


@router.get("/projects", response_model=ProjectList, summary="List projects",
            description="Newest approval first. `items` and `next_cursor` are the short form the workspace "
                        "uses; `view=mine` keeps your own projects. **Who:** planner.")
def get_projects(
    request: Request,
    q: str | None = Query(None, description="Part of the project name or id, any case"),
    country: str | None = Query(None, min_length=2, max_length=2, description="Two-letter country code, e.g. KE"),
    active: bool | None = Query(None, description="true: the closing date has not passed; false: it has. Omit for both."),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    view: Literal["all", "mine"] = "all",
    cursor: str | None = Query(None, max_length=50, description="next_cursor of the previous page; replaces offset"),
) -> dict:
    only = facts.mine(security.user_of(request) or "local") if view == "mine" else None
    try:
        start = store.decode(cursor) if cursor else offset
    except Problem as p:
        return JSONResponse(p.body(), status_code=p.status, media_type="application/problem+json")
    found = catalog.list_projects(q, country, active, limit, start, only=only)
    end = start + limit
    return {**found, "items": [facts.summary(p) for p in found["projects"]],
            "next_cursor": store.encode(end) if end < found["total"] else None}


@router.get("/projects/{project_id}", response_model=Project, summary="Get one project",
            description="**Who:** planner.", responses={404: {"description": "No such project"}})
def get_project(project_id: str = Path(description="World Bank project id, e.g. P156634")):
    return catalog.get_project(project_id) or JSONResponse({"error": "no such project"}, status_code=404)
