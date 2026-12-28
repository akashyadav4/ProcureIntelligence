"""Shared by the workspace routes: the caller, problem+json errors and paging parameters."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from procintel.api import security
from procintel.workspace.errors import Problem

PROBLEM = "application/problem+json"
Cursor = Query(None, max_length=50, description="next_cursor of the previous page")
Limit = Query(50, ge=1, le=200)


def _problem(p: Problem) -> JSONResponse:
    return JSONResponse(p.body(), status_code=p.status, media_type=PROBLEM)


class ProblemRoute(APIRoute):
    """Every error of these routes, sign-in and validation included, has the one problem shape."""

    def get_route_handler(self):
        original = super().get_route_handler()

        async def handler(request: Request) -> Response:
            try:
                return await original(request)
            except Problem as p:
                return _problem(p)
            except RequestValidationError as e:
                first = e.errors()[0]
                field = ".".join(str(x) for x in first["loc"][1:]) or str(first["loc"][0])
                return _problem(Problem(422, "invalid_input", "Invalid input", first["msg"], field))
            except HTTPException as e:
                code = {401: "not_signed_in", 403: "not_allowed"}.get(e.status_code, "error")
                return _problem(Problem(e.status_code, code, str(e.detail)))

        return handler


def router(tag: str) -> APIRouter:
    return APIRouter(tags=[tag], route_class=ProblemRoute)


def user(request: Request) -> str:
    return security.user_of(request) or "local"


def role(request: Request) -> str:
    found = getattr(request.state, "user", None)
    return found["role"] if found else "planner"
