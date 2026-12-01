"""The project catalogue: list every project, and read one. For planners and admins.

    GET /projects                    a page of projects, with filters
    GET /projects/{project_id}       one project (?include=packages adds every package with its forecast)
    GET /projects/{project_id}/documents   every document the World Bank has published for the project

These are read-only and recomputed from the current data on each call. The Monitoring routes (/monitoring/...) stay
as they are: they cover the projects with active procurement and their package forecasts.
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Path, Query
from fastapi.responses import JSONResponse

from concurrent.futures import ThreadPoolExecutor

from procintel.api.state import state
from procintel.monitoring import views
from procintel.packages import stage_timeline
from procintel.packages.schemas import ProjectStageTimelines
from procintel.projects import catalog, published
from procintel.projects.schemas import ProjectDetail, ProjectDocuments, ProjectList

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
            description="""One project: its facts, procurement summary, latest status-report rating, and **every document the World Bank has published for it**
(`documents`: procurement plans, appraisal document, agreements, environmental and social plans, audits, reports ...), each with its type, date, PDF and text links,
the link to its page and `held` (whether we also hold it), plus `projectUrl`, the project's page on the World Bank site. The documents are read from the World
Bank's public documents API and kept for up to an hour; if it cannot be reached, `documents` has only the ones we hold and `documentsComplete` is false
(`documentCount` and `documentsByType` say how many and of which kind; `GET /projects/{id}/documents` adds a type filter and paging). With `include=packages` it adds every package with its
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
    if not project:
        return JSONResponse({"error": "no such project"}, status_code=404)
    docs = published.project_documents(project_id, None, published.MAX_DOCUMENTS, 0)
    if docs:
        project["documents"] = docs["documents"]
        project["documentCount"], project["documentsByType"], project["documentsComplete"] = docs["total"], docs["byType"], docs["complete"]
    else:                                                    # cannot happen for a project we just found; keep the held reports
        project["documents"] = [d | {"pageUrl": None, "held": True} for d in project["documents"]]
        project["documentCount"], project["documentsByType"], project["documentsComplete"] = len(project["documents"]), {}, False
    return project


@router.get("/projects/{project_id}/documents", response_model=ProjectDocuments, summary="List all documents of a project",
            description="""Every document the World Bank has published for the project: procurement plans, the appraisal document, agreements, environmental and
social plans, status and completion reports, audits and more. Each has its type, date, title, a PDF link, a plain-text link and a link to its page on the World Bank site;
`held` says whether we also hold it. `GET /projects/{id}` lists only the reports we hold.

The list is read from the World Bank's public documents API when asked and kept for up to an hour; nothing is downloaded or stored. If the World Bank
cannot be reached, the documents we hold are returned with `complete: false`.

Filter with `type` (exactly as in `byType`, any case) and page with `limit` and `offset`. Newest first.

**Who:** planner (the bearer token works). **Errors:** 404 no such project.

Full guide: docs/api/README.md#projects""",
            responses={404: {"description": "No such project"}})
def get_project_documents(
    project_id: str = Path(description="World Bank project id, e.g. P176429"),
    type: str | None = Query(None, description="Only documents of this type, e.g. Procurement Plan (any case; the names are the keys of byType)"),
    limit: int = Query(100, ge=1, le=500, description="Page size"),
    offset: int = Query(0, ge=0, description="How many documents to skip"),
):
    """All the project's documents from the World Bank, with which ones we hold."""
    result = published.project_documents(project_id, type, limit, offset)
    return result if result else JSONResponse({"error": "no such project"}, status_code=404)


@router.get("/projects/{project_id}/package-timelines", response_model=ProjectStageTimelines, summary="List stage timelines of a project's packages",
            description="""`GET /packages/{id}/timeline` for every package of the project that has procurement: the stages with planned, actual and predicted days.

The project's latest public procurement plan is read once; each package's row in it is read by a language model, so a project with many packages takes
tens of seconds (`planned=false` is fast). Packages are listed as monitoring lists them: active first, finished last.

**Who:** planner (the bearer token works). **Errors:** 404 the project has no procurement packages (or no such project).

Full guide: docs/api/packages.md""",
            responses={404: {"description": "No such project or no packages"}})
def get_project_package_timelines(project_id: str = Path(description="World Bank project id, e.g. P176429"),
                                  planned: bool = Query(True, description="Read the procurement plan for the planned days (slower); false leaves them null")) -> dict:
    """The stage timeline of each package of the project."""
    full = views.project(project_id)
    if not full or not full.get("packageList"):
        return JSONResponse({"error": "no such project or it has no procurement packages"}, status_code=404)
    ids, s = [p["packageId"] for p in full["packageList"]], state()
    with ThreadPoolExecutor(3) as pool:
        packages = [t for t in pool.map(lambda i: stage_timeline.package_timeline(i, s, planned=planned), ids) if t]
    return {"projectId": project_id, "count": len(packages), "packages": packages}
