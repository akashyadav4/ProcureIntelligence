"""Geospatial explorer."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from procintel.geospatial import explorer

router = APIRouter(tags=["geospatial"])


@router.get("/geospatial", summary="Map, filters, layers and records for a scope", description="**Who:** planner.")
def get_geospatial(
    subject: Literal["projects", "countries", "regions", "packages", "suppliers", "locations"] = "projects",
    country: str | None = Query(None, min_length=2, max_length=2), sector: str | None = None, projectId: str | None = None,
) -> dict:
    return explorer.overview(subject, country, sector, projectId)


@router.get("/geospatial/projects/{project_id}/implementation", summary="Implementation view of one project",
            description="**Who:** planner.", responses={404: {"description": "No such project"}})
def get_implementation(project_id: str):
    return explorer.implementation(project_id) or JSONResponse({"error": "no such project"}, status_code=404)


@router.get("/geospatial/data", summary="Data available to the map",
            description="Without `sourceId`: the catalog. With it: that source's fields and a sample. **Who:** planner.",
            responses={404: {"description": "No such source"}})
def get_data(sourceId: str | None = None):
    return explorer.data_catalog(sourceId) or JSONResponse({"error": "no such source"}, status_code=404)
