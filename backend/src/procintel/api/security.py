"""Who is calling: the session cookie names a signed-in user (procintel.auth); require() guards an endpoint by role.
Code that cannot hold a browser cookie (another team's scripts or dev server) may instead send the fixed shared token
PROCINTEL_API_TOKEN as "Authorization: Bearer <token>"; it acts as a planner, never as an admin. A Microsoft Entra ID access token sent the
same way (procintel.auth.oidc) is accepted when it is configured, with the role its claims carry.

The user is put on request.state.user for the route (the response log records a pseudonymous id of it).
"""
from __future__ import annotations

import hmac
import os

from fastapi import HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

from procintel.auth import has_role, oidc, service
from procintel.core import visibility

COOKIE = "procintel_session"
API_TOKEN_ENV = "PROCINTEL_API_TOKEN"
API_TOKEN_MIN_LENGTH = 24        # shorter values are ignored, so a typo cannot open the API with a guessable token
API_TOKEN_USER = {"username": "api-token", "role": "planner"}   # fixed: the token can never be an admin


def token(request: Request) -> str | None:
    return request.cookies.get(COOKIE)


def api_token_user(request: Request) -> dict | None:
    """The shared-token caller, or None when the setting is off, the header is absent or the token differs.
    Compared in constant time; the token itself is never logged."""
    expected = os.environ.get(API_TOKEN_ENV, "").strip()
    scheme, _, supplied = request.headers.get("authorization", "").partition(" ")
    if len(expected) < API_TOKEN_MIN_LENGTH or scheme.lower() != "bearer" or not supplied.strip():
        return None
    return dict(API_TOKEN_USER) if hmac.compare_digest(supplied.strip().encode(), expected.encode()) else None


def oidc_user(request: Request) -> dict | None:
    """A caller whose bearer value is a valid Entra ID (OpenID Connect) access token with a PRISM role (procintel.auth.oidc)."""
    scheme, _, supplied = request.headers.get("authorization", "").partition(" ")
    return oidc.user_from_token(supplied.strip()) if scheme.lower() == "bearer" else None


def current_user(request: Request) -> dict | None:
    return api_token_user(request) or oidc_user(request) or service.user_for(token(request))


def require(role: str):
    """A FastAPI dependency: 401 without a session, 403 when the caller's role ranks below `role`
    (planner < admin, procintel.auth.ROLES)."""
    async def dependency(request: Request) -> dict:
        user = await run_in_threadpool(current_user, request)
        if user is None:
            raise HTTPException(401, "sign in first")
        if not has_role(user["role"], role):
            raise HTTPException(403, f"this needs the {role} role")
        request.state.user = user
        # Dev mode (core/visibility.py): limit what this request can read. This runs in the request's own task (not a thread), so the
        # setting reaches the endpoint and every thread it starts.
        visibility.bind(user["role"])
        return user
    dependency.__name__ = f"require_{role}"
    return dependency


def set_session(response: Response, value: str) -> None:
    response.set_cookie(COOKIE, value, max_age=int(service.SESSION_LIFETIME.total_seconds()), httponly=True,
                        samesite="lax", secure=os.environ.get("PROCINTEL_COOKIE_SECURE", "1") != "0", path="/")


def clear_session(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")


def user_of(request: Request) -> str | None:
    """The signed-in username for this request (set by require), or None."""
    user = getattr(request.state, "user", None)
    return user["username"] if user else None
