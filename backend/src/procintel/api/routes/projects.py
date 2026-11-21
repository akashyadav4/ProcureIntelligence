"""The project catalogue: list every project, and read one. For planners and admins.

    GET /projects                    a page of projects, with filters
    GET /projects/{project_id}       one project (?include=packages adds every package with its forecast)

These are read-only and recomputed from the current data on each call. The Monitoring routes (/monitoring/...) stay
as they are: they cover the projects with active procurement and their package forecasts.
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from procintel.projects import catalog
from procintel.projects.schemas import ProjectDetail, ProjectList

router = APIRouter(tags=["projects"])


@router.get("/projects", response_model=ProjectList, summary="List projects")
def get_projects(
    q: str | None = Query(None, description="Part of the project name or id, any case"),
    country: str | None = Query(None, min_length=2, max_length=2, description="Two-letter country code, e.g. KE"),
    active: bool | None = Query(None, description="true: the closing date has not passed; false: it has. "
                                                  "Omit for both. Projects with no closing date match neither."),
    tracked: bool | None = Query(None, description="true: has packages with active procurement; false: has none"),
    limit: int = Query(50, ge=1, le=200, description="Page size"),
    offset: int = Query(0, ge=0, description="How many projects to skip"),
) -> dict:
    """Every project in the data, newest board approval first, not only the ones with procurement packages."""
    return catalog.list_projects(q, country, active, tracked, limit, offset)


@router.get("/projects/{project_id}", response_model=ProjectDetail, response_model_exclude_unset=True,
            summary="One project", responses={404: {"description": "No such project"}})
def get_project(
    project_id: str,
    include: list[Literal["packages"]] = Query([], description="packages: add every package with its forecast "
                                                               "(slower: a forecast is computed for each active package)"),
):
    """The project's facts, its procurement summary, its latest status-report rating and its reports. A project with
    no procurement packages answers too, with zero counts."""
    project = catalog.get_project(project_id, include_packages="packages" in include)
    return project if project else JSONResponse({"error": "no such project"}, status_code=404)
