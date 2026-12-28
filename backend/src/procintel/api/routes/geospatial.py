"""Geospatial explorer."""
from __future__ import annotations

import json
import re
from datetime import date
from typing import Literal

from fastapi import APIRouter, File, Form, Query, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from procintel.api import security
from procintel.geospatial import assistant, explorer, filters, implementation, sources

router = APIRouter(tags=["geospatial"])
Subject = Literal["projects", "countries", "regions", "packages", "suppliers", "locations", "events"]


def _bad(reason: str) -> JSONResponse:
    return JSONResponse({"error": reason}, status_code=400)


def _user(request: Request) -> str:
    return security.user_of(request) or "local"


@router.get("/geospatial", summary="Map, filters, layers and records for a scope",
            description="Every text filter can be repeated; any of its values matches. `rules` takes custom rules as JSON: "
                        '`[{"name", "match": "all"|"any", "enabled", "conditions": [{"field", "op", "value"}]}]` with the fields '
                        "and conditions listed under `filterFields`. **Who:** planner.",
            responses={400: {"description": "A filter is wrong; `error` says why"}})
def get_geospatial(
    subject: Subject = "projects",
    region: list[str] | None = Query(None), country: list[str] | None = Query(None, description="Country code or name"),
    projectId: list[str] | None = Query(None), sector: list[str] | None = Query(None), theme: list[str] | None = Query(None),
    projectStatus: list[str] | None = Query(None), stage: list[str] | None = Query(None), category: list[str] | None = Query(None),
    method: list[str] | None = Query(None), agency: list[str] | None = Query(None), severity: list[str] | None = Query(None),
    place: list[str] | None = Query(None), precision: list[str] | None = Query(None),
    minValueUsd: float | None = Query(None, ge=0), maxValueUsd: float | None = Query(None, ge=0),
    signedFrom: date | None = None, signedTo: date | None = None,
    bounds: str | None = Query(None, description="west,south,east,north in degrees"),
    asOf: date | None = Query(None, description="Show what was on record at this past date"),
    q: str | None = Query(None, max_length=200, description="Words to look for in the names and ids of the subject"),
    preset: Literal["portfolio", "ttl", "implementation"] | None = None, colourBy: str | None = None, sizeBy: str | None = None,
    rules: str | None = Query(None, max_length=20000),
):
    box = None
    if bounds:
        try:
            west, south, east, north = (float(x) for x in bounds.split(","))
        except ValueError:
            return _bad("bounds needs four numbers: west,south,east,north")
        if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
            return _bad("bounds must be west < east within 180 and south < north within 90")
        box = (west, south, east, north)
    custom = []
    if rules:
        try:
            custom = json.loads(rules)
        except ValueError:
            return _bad("rules is not valid JSON")
        if not isinstance(custom, list) or not all(
                isinstance(r, dict) and isinstance(r.get("conditions"), list) and all(isinstance(c, dict) for c in r["conditions"])
                for r in custom):
            return _bad("rules must be a list of rules, each with a list of conditions")
    wanted = {"region": region, "country": country, "project": projectId, "sector": sector, "theme": theme,
              "projectStatus": projectStatus, "stage": stage, "category": category, "method": method, "agency": agency,
              "severity": severity, "place": place, "precision": precision,
              "valueUsd": [minValueUsd, maxValueUsd] if minValueUsd is not None or maxValueUsd is not None else None,
              "signedOn": [d.isoformat() if d else None for d in (signedFrom, signedTo)] if signedFrom or signedTo else None}
    for name, options in (("colourBy", explorer.COLOURS), ("sizeBy", explorer.SIZES)):
        value = colourBy if name == "colourBy" else sizeBy
        if value and value not in options[subject]:
            return _bad(f"{name} for {subject} is one of: {', '.join(options[subject]) or 'nothing'}")
    try:
        return explorer.overview(subject, wanted, custom, q, box, asOf.isoformat() if asOf else None, preset, colourBy, sizeBy)
    except filters.BadFilter as e:
        return _bad(str(e))


@router.get("/geospatial/projects/{project_id}/implementation", summary="Implementation view of one project",
            description="`asOf` shows the latest report published by that date; `compareTo` picks the earlier one to compare "
                        "with. **Who:** planner.", responses={404: {"description": "No such project"}})
def get_implementation(project_id: str, asOf: date | None = None, compareTo: date | None = None):
    return implementation.view(project_id, asOf.isoformat() if asOf else None, compareTo.isoformat() if compareTo else None) \
        or JSONResponse({"error": "no such project"}, status_code=404)


@router.get("/geospatial/data", summary="Data available to the map",
            description="Without `sourceId`: the catalog, searched with `q`. With it: that source's fields and a sample. "
                        "**Who:** planner.", responses={404: {"description": "No such source"}})
def get_data(request: Request, sourceId: str | None = None, q: str | None = Query(None, max_length=200),
             category: Literal["project", "my data"] | None = None):
    return sources.catalog(_user(request), sourceId, q, category) or JSONResponse({"error": "no such source"}, status_code=404)


@router.post("/geospatial/data", summary="Add your own data", status_code=201,
             description="A form with `file` (csv, json, geojson, txt, md or pdf, up to 5 MB) or `url` (https, on an allowed "
                         "host). Only you can see it, and the map does not change. **Who:** planner.",
             responses={400: {"description": "It could not be read; `error` says why"}})
def add_data(request: Request, file: UploadFile | None = File(None), url: str | None = Form(None, max_length=2000),
             title: str | None = Form(None, max_length=200)):
    try:
        body = file.file.read(sources.MAX_BYTES + 1) if file else None
        return sources.add(_user(request), title, body, re.sub(r"[^\w. -]", "_", file.filename or "") if file else None, url or None)
    except sources.BadSource as e:
        return _bad(str(e))


@router.delete("/geospatial/data/{source_id}", summary="Remove data you added", description="**Who:** planner.",
               responses={404: {"description": "No such source of yours"}})
def delete_data(request: Request, source_id: str):
    return {"removed": source_id} if sources.remove(_user(request), source_id) else \
        JSONResponse({"error": "no such source"}, status_code=404)


class MapState(BaseModel):
    subject: Subject | None = None
    projectId: str | None = None
    rules: list[dict] = Field(default_factory=list, max_length=20)


class Question(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    map: MapState = Field(default_factory=MapState, description="The map as it is now")
    sourceIds: list[str] = Field(default_factory=list, max_length=10, description="Sources attached to the question")


@router.post("/geospatial/ask", summary="Ask the map agent",
             description="Answers from the loaded records, or returns the map settings to change. It understands fixed wordings, "
                         "not free text: `basis` is `rules`. **Who:** planner.",
             responses={400: {"description": "A rule of the map is wrong"}})
def ask(request: Request, body: Question):
    try:
        return assistant.ask(_user(request), body.question, body.map.model_dump(), body.sourceIds)
    except filters.BadFilter as e:
        return _bad(str(e))
