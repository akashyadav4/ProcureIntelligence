"""Geospatial explorer."""
from __future__ import annotations

import json
import re
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from procintel.api import security
from procintel.geospatial import assistant, explorer, filters, implementation, sources

router = APIRouter(tags=["geospatial"])
Subject = Literal["projects", "countries", "regions", "packages", "suppliers", "locations", "events"]
Records = Literal["projects", "countries", "regions", "packages", "suppliers", "locations", "events", "contracts", "warnings",
                  "relationships"]


def _bad(reason: str) -> JSONResponse:
    return JSONResponse({"error": reason}, status_code=400)


def _user(request: Request) -> str:
    return security.user_of(request) or "local"


class Filters:
    """The filters both map endpoints take."""

    def __init__(
        self,
        region: list[str] | None = Query(None), country: list[str] | None = Query(None, description="Country code or name"),
        projectId: list[str] | None = Query(None), sector: list[str] | None = Query(None), theme: list[str] | None = Query(None),
        projectStatus: list[str] | None = Query(None), stage: list[str] | None = Query(None), category: list[str] | None = Query(None),
        method: list[str] | None = Query(None), agency: list[str] | None = Query(None), severity: list[str] | None = Query(None),
        place: list[str] | None = Query(None), precision: list[str] | None = Query(None),
        minValueUsd: float | None = Query(None, ge=0, allow_inf_nan=False),
        maxValueUsd: float | None = Query(None, ge=0, allow_inf_nan=False),
        signedFrom: date | None = None, signedTo: date | None = None,
        bounds: str | None = Query(None, description="west,south,east,north in degrees"),
        asOf: date | None = Query(None, description="Show what was on record at this past date"),
        q: str | None = Query(None, max_length=200, description="Words to look for in the names and ids of the subject"),
        preset: Literal["portfolio", "ttl", "implementation"] | None = None,
        rules: str | None = Query(None, max_length=20000),
    ):
        self.wanted = {
            "region": region, "country": country, "project": projectId, "sector": sector, "theme": theme,
            "projectStatus": projectStatus, "stage": stage, "category": category, "method": method, "agency": agency,
            "severity": severity, "place": place, "precision": precision,
            "valueUsd": [minValueUsd, maxValueUsd] if minValueUsd is not None or maxValueUsd is not None else None,
            "signedOn": [d.isoformat() if d else None for d in (signedFrom, signedTo)] if signedFrom or signedTo else None}
        self.bounds, self.rules, self.q, self.preset = bounds, rules, q, preset
        self.as_of = asOf.isoformat() if asOf else None

    def read(self) -> dict:
        """As arguments of the explorer; a wrong one raises BadFilter."""
        box, custom = None, []
        if self.bounds:
            try:
                west, south, east, north = (float(x) for x in self.bounds.split(","))
            except ValueError as e:
                raise filters.BadFilter("bounds needs four numbers: west,south,east,north") from e
            if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
                raise filters.BadFilter("bounds must be west < east within 180 and south < north within 90")
            box = (west, south, east, north)
        if self.rules:
            try:
                custom = json.loads(self.rules)
            except (ValueError, RecursionError) as e:
                raise filters.BadFilter("rules is not valid JSON") from e
        return {"wanted": self.wanted, "custom": custom, "q": self.q, "bounds": box, "as_of": self.as_of, "preset": self.preset}


@router.get("/geospatial", summary="Map totals, clusters, legend and filters for a scope",
            description="Counts and groups only; read the records behind them from `/geospatial/records` with the same filters. "
                        "Every text filter can be repeated; any of its values matches. `rules` takes custom rules as JSON: "
                        '`[{"name", "match": "all"|"any", "enabled", "conditions": [{"field", "op", "value"}]}]` with the fields '
                        "and conditions listed under `filterFields`. **Who:** planner.",
            responses={400: {"description": "A filter is wrong; `error` says why"}})
def get_geospatial(subject: Subject = "projects", scope: Filters = Depends(), colourBy: str | None = None, sizeBy: str | None = None):
    for name, options, value in (("colourBy", explorer.COLOURS, colourBy), ("sizeBy", explorer.SIZES, sizeBy)):
        if value and value not in options[subject]:
            return _bad(f"{name} for {subject} is one of: {', '.join(options[subject]) or 'nothing'}")
    try:
        return explorer.overview(subject, colour_by=colourBy, size_by=sizeBy, **scope.read())
    except filters.BadFilter as e:
        return _bad(str(e))


@router.get("/geospatial/records", summary="The records behind the map, a page at a time",
            description="Takes the filters of `/geospatial`, and `total` is the same. Ask for the next page with `offset` = "
                        "`nextOffset`, which is null on the last one. Lists of ids inside a record stop at 100. **Who:** planner.",
            responses={400: {"description": "A filter is wrong; `error` says why"}})
def get_records(type: Records = "projects", scope: Filters = Depends(), limit: int = Query(50, ge=1, le=200),
                offset: int = Query(0, ge=0, le=10**9)):
    try:
        return explorer.page(type, limit=limit, offset=offset, **scope.read())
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
