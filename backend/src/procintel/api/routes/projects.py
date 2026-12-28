"""Projects, read from gold.project_profile."""
from __future__ import annotations

from fastapi import APIRouter, Path, Query
from fastapi.responses import JSONResponse

from procintel.projects import catalog
from procintel.projects.schemas import Project, ProjectList

router = APIRouter(tags=["projects"])


@router.get("/projects", response_model=ProjectList, summary="List projects",
            description="Newest approval first. **Who:** planner.")
def get_projects(
    q: str | None = Query(None, description="Part of the project name or id, any case"),
    country: str | None = Query(None, min_length=2, max_length=2, description="Two-letter country code, e.g. KE"),
    active: bool | None = Query(None, description="true: the closing date has not passed; false: it has. Omit for both."),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
) -> dict:
    return catalog.list_projects(q, country, active, limit, offset)


@router.get("/projects/{project_id}", response_model=Project, summary="Get one project",
            description="**Who:** planner.", responses={404: {"description": "No such project"}})
def get_project(project_id: str = Path(description="World Bank project id, e.g. P156634")):
    return catalog.get_project(project_id) or JSONResponse({"error": "no such project"}, status_code=404)
