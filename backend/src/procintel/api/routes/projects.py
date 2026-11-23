"""The project catalogue: list every project, and read one. For planners and admins.

    GET /projects                    a page of projects, with filters
    GET /projects/{project_id}       one project (?include=packages adds every package with its forecast)

These are read-only and recomputed from the current data on each call. The Monitoring routes (/monitoring/...) stay
as they are: they cover the projects with active procurement and their package forecasts.
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Path, Query
from fastapi.responses import JSONResponse

from procintel.projects import catalog
from procintel.projects.schemas import ProjectDetail, ProjectList

router = APIRouter(tags=["projects"])


@router.get("/projects", response_model=ProjectList, summary="List projects",
            description="""Every project in the data, newest board approval first, with its country, dates and package counts. Not only the
projects with procurement packages.

Filter by `q` (part of the name or id), `country`, `active` (closing date not passed) and `tracked` (has active procurement), and
page with `limit` and `offset`. `total` counts all matches before paging.

**Who:** planner (the bearer token works). **Errors:** 400 for an invalid parameter.

Full guide: docs/api/README.md#projects""")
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
            summary="Get one project",
            description="""One project: its facts, procurement summary, latest status-report rating, and its reports with PDF and text links
(`documents`), plus `projectUrl`, the project's page on the World Bank site. With `include=packages` it adds every package with its
forecast (slower: a forecast is computed for each active package).

**Who:** planner (the bearer token works). **Errors:** 404 no such project.

Full guide: docs/api/README.md#projects""",
            responses={404: {"description": "No such project"}})
def get_project(
    project_id: str = Path(description="World Bank project id, e.g. P181295"),
    include: list[Literal["packages"]] = Query([], description="packages: add every package with its forecast "
                                                               "(slower: a forecast is computed for each active package)"),
):
    """The project's facts, its procurement summary, its latest status-report rating and its reports. A project with
    no procurement packages answers too, with zero counts."""
    project = catalog.get_project(project_id, include_packages="packages" in include)
    return project if project else JSONResponse({"error": "no such project"}, status_code=404)
