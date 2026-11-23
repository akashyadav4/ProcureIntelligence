"""Sign-in, the current user, and account management (admins)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request, Response
from fastapi.responses import JSONResponse

from procintel.api import security
from procintel.api.schemas import Login, NewUser, SignUp, UserUpdate
from procintel.auth import service, store

router = APIRouter()
admin = [Depends(security.require("admin"))]


@router.post(
    "/auth/login",
    summary="Sign in",
    description="""Sign in with a user name and password; the server sets the `procintel_session` cookie.
Returns the user (`username`, `role`) and `mode` (`local` = accounts, `off` = sign-in is off, everyone is admin).
`portal` says which sign-in page was used: `planner` admits planners only, `admin` admits admins only; leave it out to admit both.
**Who:** open.
**Errors:** 401 wrong user name or password, wrong portal for the account, or an access request still waiting for approval;
429 after 5 failed attempts for a few minutes.

Full guide: docs/api/auth.md""",
    responses={401: {"description": "Wrong credentials, wrong portal, or access request not yet approved"},
               429: {"description": "Too many failed attempts; try again in a few minutes"}},
)
def login(req: Login, request: Request, response: Response) -> dict:
    if service.mode() == "off":
        return {"username": "local", "role": "admin", "mode": "off"}
    try:
        token, user = service.login(req.username, req.password, request.client.host if request.client else "?", req.portal)
    except service.LoginRefused as e:
        return JSONResponse({"error": str(e)}, status_code=e.status)
    security.set_session(response, token)
    return user | {"mode": "local"}


@router.post(
    "/auth/signup",
    summary="Ask for a planner account",
    description="""Send a request for a planner account. It is a request, not a working account: it can sign in once an admin approves it.
Returns `{"ok": true}`.
**Who:** open.
**Errors:** 400 bad user name or password, or sign-in is switched off on this server; 429 too many requests from one client.

Full guide: docs/api/auth.md""",
    responses={400: {"description": "Invalid user name or password, or sign-in is off"},
               429: {"description": "Too many requests from this client"}},
)
def signup(req: SignUp, request: Request) -> dict:
    """Ask for a planner account; it works once an admin enables it in Settings, Accounts."""
    if service.mode() == "off":
        return JSONResponse({"error": "sign-in is off on this server"}, status_code=400)
    try:
        service.request_access(req.username, req.password, request.client.host if request.client else "?")
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    except service.LoginRefused as e:
        return JSONResponse({"error": str(e)}, status_code=e.status)
    return {"ok": True}


@router.post(
    "/auth/logout",
    summary="Sign out",
    description="""End the current session and clear the session cookie.
Returns `{"ok": true}`. It takes no body and is harmless when nobody is signed in.
**Who:** open.
**Errors:** none.

Full guide: docs/api/auth.md""",
)
def logout(request: Request, response: Response) -> dict:
    if t := security.token(request):
        service.logout(t)
    security.clear_session(response)
    return {"ok": True}


@router.get(
    "/auth/me",
    summary="Show who is signed in",
    description="""Return the signed-in user (`username`, `role`) and `mode` (`local` = accounts, `off` = no sign-in, everyone is admin).
Use it to check whether a cookie or bearer token is accepted.
**Who:** open (answers 401 when nobody is signed in).
**Errors:** 401 not signed in (the body still carries `mode`).

Full guide: docs/api/auth.md""",
    responses={401: {"description": "Not signed in"}},
)
def me(request: Request) -> dict:
    user = security.current_user(request)
    if user is None:
        return JSONResponse({"error": "not signed in", "mode": service.mode()}, status_code=401)
    return user | {"mode": service.mode()}


@router.get(
    "/auth/users",
    dependencies=admin,
    summary="List accounts",
    description="""List every account, including access requests waiting for approval.
Returns `{"users": [...]}`; each user has `username`, `role`, `active` and `createdAt`.
**Who:** admin.
**Errors:** 401 not signed in; 403 not an admin (a planner or the bearer token).

Full guide: docs/api/auth.md""",
    responses={401: {"description": "Not signed in"}, 403: {"description": "Admin only"}},
)
def list_users() -> dict:
    return {"users": store.users()}


@router.post(
    "/auth/users",
    dependencies=admin,
    summary="Create an account",
    description="""Create an account with a user name, password and role (`planner` or `admin`).
Returns `{"users": [...]}`, the full list after the change.
**Who:** admin.
**Errors:** 400 weak password, a user name that already exists or is too long; 401 not signed in; 403 admin only.

Full guide: docs/api/auth.md""",
    responses={400: {"description": "Weak password, duplicate or too long user name"},
               401: {"description": "Not signed in"}, 403: {"description": "Admin only"}},
)
def create_user(req: NewUser) -> dict:
    try:
        service.create_user(req.username, req.password, req.role)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"users": store.users()}


@router.patch(
    "/auth/users/{username}",
    dependencies=admin,
    summary="Change an account or approve a request",
    description="""Change an account's role, active flag or password. Setting `active: true` approves an access request.
Returns `{"users": [...]}`, the full list after the change.
**Who:** admin.
**Errors:** 400 invalid value, or you tried to deactivate or demote your own account; 401 not signed in;
403 admin only; 404 unknown user name.

Full guide: docs/api/auth.md""",
    responses={400: {"description": "Invalid value, or you tried to remove your own admin access"},
               401: {"description": "Not signed in"}, 403: {"description": "Admin only"},
               404: {"description": "No such user"}},
)
def update_user(username: Annotated[str, Path(description="User name of the account to change")], req: UserUpdate, request: Request) -> dict:
    if username == security.user_of(request) and (req.active is False or (req.role is not None and req.role != "admin")):
        return JSONResponse({"error": "you cannot remove your own admin access"}, status_code=400)
    try:
        service.update_user(username, req.role, req.active, req.password)
    except KeyError:
        return JSONResponse({"error": f"no user {username!r}"}, status_code=404)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"users": store.users()}


@router.delete(
    "/auth/users/{username}",
    dependencies=admin,
    summary="Remove an account or decline a request",
    description="""Delete an account, or decline an access request. You cannot remove your own account.
Returns `{"users": [...]}`, the full list after the change.
**Who:** admin.
**Errors:** 400 you tried to remove your own account; 401 not signed in; 403 admin only; 404 unknown user name.

Full guide: docs/api/auth.md""",
    responses={400: {"description": "You cannot remove your own account"},
               401: {"description": "Not signed in"}, 403: {"description": "Admin only"},
               404: {"description": "No such user"}},
)
def remove_user(username: Annotated[str, Path(description="User name of the account to remove")], request: Request) -> dict:
    """Remove an account, or decline an access request (procintel.auth.service.remove_user); not your own."""
    if username == security.user_of(request):
        return JSONResponse({"error": "you cannot remove your own account"}, status_code=400)
    if not service.remove_user(username):
        return JSONResponse({"error": f"no user {username!r}"}, status_code=404)
    return {"users": store.users()}
