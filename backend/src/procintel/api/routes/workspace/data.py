"""Data views, saved queries and teams."""
from __future__ import annotations

from fastapi import Request, Response

from procintel.api.routes.workspace.base import Cursor, Limit, router as make, user
from procintel.workspace import store, views
from procintel.workspace.errors import unavailable
from procintel.workspace.models import DataViewSave, SavedQueryCreate

router = make("workspace: data and teams")
NO_RESULTS = unavailable(("results", "The settings are saved. Running a data query is not available yet."))


@router.get("/workspace/data", summary="Data views", description="**Who:** planner.")
def data_view_list(request: Request, cursor: str | None = Cursor, limit: int = Limit):
    return store.page(store.all_of("data_view", user(request)), cursor, limit)


@router.post("/workspace/data", status_code=201, summary="Save a data view", description="**Who:** planner.")
def add_data_view(request: Request, body: DataViewSave):
    return {**store.create("data_view", user(request), body.model_dump(exclude_none=True)), "unavailable": NO_RESULTS}


@router.get("/workspace/data/{view_id}", summary="One data view", description="**Who:** planner.")
def get_data_view(request: Request, view_id: str):
    return {**store.get("data_view", user(request), view_id), "unavailable": NO_RESULTS}


@router.put("/workspace/data/{view_id}", summary="Save changes to a data view", description="**Who:** planner.")
def put_data_view(request: Request, view_id: str, body: DataViewSave):
    store.get("data_view", user(request), view_id)
    return {**store.update("data_view", user(request), view_id, body.model_dump(exclude_none=True)), "unavailable": NO_RESULTS}


@router.delete("/workspace/data/{view_id}", status_code=204, summary="Delete a data view", description="**Who:** planner.")
def delete_data_view(request: Request, view_id: str):
    store.delete("data_view", user(request), view_id)
    return Response(status_code=204)


@router.get("/workspace/queries", summary="Saved queries", description="**Who:** planner.")
def saved_query_list(request: Request, cursor: str | None = Cursor, limit: int = Limit):
    return store.page(store.all_of("saved_query", user(request)), cursor, limit)


@router.post("/workspace/queries", status_code=201, summary="Save a query", description="**Who:** planner.")
def add_saved_query(request: Request, body: SavedQueryCreate):
    return {**store.create("saved_query", user(request), body.model_dump(exclude_none=True)), "unavailable": NO_RESULTS}


@router.get("/workspace/queries/{query_id}", summary="One query", description="**Who:** planner.")
def get_saved_query(request: Request, query_id: str):
    return {**store.get("saved_query", user(request), query_id), "unavailable": NO_RESULTS}


@router.put("/workspace/queries/{query_id}", summary="Save changes to a query", description="**Who:** planner.")
def put_saved_query(request: Request, query_id: str, body: SavedQueryCreate):
    store.get("saved_query", user(request), query_id)
    return {**store.update("saved_query", user(request), query_id, body.model_dump(exclude_none=True)), "unavailable": NO_RESULTS}


@router.delete("/workspace/queries/{query_id}", status_code=204, summary="Delete a query", description="**Who:** planner.")
def delete_saved_query(request: Request, query_id: str):
    store.delete("saved_query", user(request), query_id)
    return Response(status_code=204)


@router.get("/workspace/teams", summary="My teams", description="**Who:** planner.")
def teams(request: Request):
    return {"items": views.teams(user(request)), "unavailable": views.TEAM_LIMITS}


@router.get("/workspace/teams/{team_id}", summary="One team", description="**Who:** planner.")
def team(request: Request, team_id: str):
    return views.team(user(request), team_id)
