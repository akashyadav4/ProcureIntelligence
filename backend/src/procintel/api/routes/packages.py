"""Packages: the paths and field names the screens read. A package id contains a slash (P156634/REF), so the longer
routes are declared before the plain one."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from procintel.packages import record, site_map, timeline
from procintel.projects import catalog

router = APIRouter(tags=["packages"])
NOT_FOUND = {404: {"description": "No such package"}}


def _error(status: int, message: str) -> JSONResponse:
    return JSONResponse({"error": message}, status_code=status)


def _or_404(found):
    return found if found is not None else _error(404, "no such package")


@router.get("/projects/{project_id}/package-timelines", summary="Stages of every package of a project",
            description="**Who:** planner.", responses={404: {"description": "No such project"}})
def package_timelines(project_id: str, planned: bool = True):
    if not catalog.get_project(project_id):
        return _error(404, "no such project")
    return timeline.project(project_id, planned)


@router.get("/packages/{package_id:path}/timeline", summary="Stages and milestones of a package",
            description="**Who:** planner.", responses=NOT_FOUND)
def package_timeline(package_id: str, planned: bool = True):
    return _or_404(timeline.one(package_id, planned))


@router.get("/packages/{package_id:path}/actions", summary="What the plan row of a package leaves blank",
            description="**Who:** planner.", responses={**NOT_FOUND, 422: {"description": "No plan row"}})
def package_actions(package_id: str):
    found = record.actions(package_id)
    if found is None:
        return _or_404(found)
    if not found.pop("plan"):
        return _error(422, "a readable procurement plan is unavailable for this package")
    return found


@router.get("/packages/{package_id:path}/risks-and-lessons", summary="Rule warnings of a package",
            description="**Who:** planner.", responses=NOT_FOUND)
def package_risks(package_id: str):
    return _or_404(record.risks_and_lessons(package_id))


@router.get("/packages/{package_id:path}/map", summary="Where a package is, as far as the data says",
            description="**Who:** planner.", responses={**NOT_FOUND, 422: {"description": "Bad asOf"}})
def package_map(package_id: str, asOf: date | None = None, includeSatellite: bool = False):
    if asOf and asOf > date.today():
        return _error(422, "asOf cannot be in the future")
    return _or_404(site_map.snapshot(package_id, asOf, includeSatellite))


@router.get("/packages/{package_id:path}", summary="One package", description="**Who:** planner.", responses=NOT_FOUND)
def package_detail(package_id: str, comparables: int = Query(5, ge=0, le=20)):
    return _or_404(record.detail(package_id, comparables))
