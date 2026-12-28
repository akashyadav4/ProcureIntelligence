"""Your own data and models. They can be registered; reading and checking them is not built."""
from __future__ import annotations

from typing import Literal

from fastapi import Request

from procintel.api.routes.workspace.base import Cursor, Limit, router as make, user
from procintel.workspace import store, views
from procintel.workspace.models import ExtensionCreate, MatchDecision

router = make("workspace: extensions")
E = "/workspace/extensions/{extension_id}"


@router.get("/workspace/extensions", summary="My extensions or the approved catalogue", description="**Who:** planner.")
def extensions(request: Request, type: Literal["data", "model"] | None = None, in_catalog: bool | None = None,
               cursor: str | None = Cursor, limit: int = Limit):
    found = [views.extension(x) for x in store.all_of("extension", user(request))
             if (not type or x["type"] == type) and (in_catalog is None or x["in_catalog"] == in_catalog)]
    return store.page(found, cursor, limit)


@router.post("/workspace/extensions", status_code=202, summary="Register your own data or model", description="**Who:** planner.")
def add_extension(request: Request, body: ExtensionCreate):
    return views.add_extension(user(request), body)


@router.get(E, summary="One extension", description="**Who:** planner.")
def extension(request: Request, extension_id: str):
    return views.extension(store.get("extension", user(request), extension_id))


@router.get(E + "/validation", summary="Check results", description="**Who:** planner.")
def validation(request: Request, extension_id: str):
    return views.validation(user(request), extension_id)


@router.get(E + "/matches", summary="Names that may be the same", description="**Who:** planner.")
def matches(request: Request, extension_id: str, cursor: str | None = Cursor, limit: int = Limit):
    return views.matches(user(request), extension_id)


@router.put(E + "/matches/{match_id}/decision", summary="Confirm or reject a match", description="**Who:** planner.")
def decide(request: Request, extension_id: str, match_id: str, body: MatchDecision):
    raise views.no_match(user(request), extension_id)


@router.get(E + "/usage", summary="Where an extension is used", description="**Who:** planner.")
def usage(request: Request, extension_id: str):
    return views.usage(user(request), extension_id)
