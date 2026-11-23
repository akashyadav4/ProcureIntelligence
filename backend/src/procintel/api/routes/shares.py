"""Temporary read-only links to a plan or an assessment (procintel.reports.shares)."""
from __future__ import annotations

import re
from typing import Annotated

from fastapi import APIRouter, Path, Request
from fastapi.responses import JSONResponse

from procintel.auth import has_role
from procintel.reports import shares

router = APIRouter()
_ID = re.compile(r"^[A-Za-z0-9_-]{8,40}$")


def _user(request: Request) -> tuple[str | None, bool]:
    user = getattr(request.state, "user", None)
    return (user["username"] if user else None), bool(user and has_role(user["role"], "admin"))


@router.post(
    "/shares",
    summary="Create a share link",
    description="""Create a temporary read-only link to a snapshot of a plan or an assessment.
Send `{"kind": "plan" or "assessment", "body": {...}}`; the body is at most 2 MB.
Returns `id`, `kind`, `createdAt` and `expiresAt` (7 days by default).
**Who:** planner.
**Errors:** 400 unknown kind, missing or oversized body; 401 not signed in.

Full guide: docs/api/shares.md""",
    responses={400: {"description": "Unknown kind, or a missing or too large body"}, 401: {"description": "Not signed in"}},
)
async def post_share(request: Request) -> dict:
    body = await request.json()
    if not isinstance(body, dict) or not isinstance(body.get("body"), dict):
        return JSONResponse({"error": "send {kind, body}"}, status_code=400)
    try:
        return shares.create(str(body.get("kind")), body["body"], _user(request)[0])
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.get(
    "/shares/{share_id}",
    summary="Open a share link",
    description="""Return the snapshot behind a share link: `id`, `kind`, `body`, `createdBy`, `createdAt` and `expiresAt`.
The snapshot does not change when the original plan does.
**Who:** planner (the link is not public).
**Errors:** 401 not signed in; 404 unknown, expired, deleted or malformed id.

Full guide: docs/api/shares.md""",
    responses={401: {"description": "Not signed in"}, 404: {"description": "This link has expired or does not exist"}},
)
def get_share(share_id: Annotated[str, Path(description="Share link id: 8 to 40 letters, digits, underscores or dashes")]) -> dict:
    found = shares.get(share_id) if _ID.match(share_id) else None
    return found if found else JSONResponse({"error": "this link has expired or does not exist"}, status_code=404)


@router.put(
    "/shares/{share_id}",
    summary="Update a share link",
    description="""Replace the snapshot behind the same link with an edited plan or assessment. Send `{"body": {...}}`.
Returns the link as opening it shows it; saving renews the expiry.
Only the creator can do this; anyone else gets 404 and can make a new link.
**Who:** planner (creator only).
**Errors:** 400 malformed or oversized body; 401 not signed in; 404 not your link or unknown id.

Full guide: docs/api/shares.md""",
    responses={400: {"description": "Malformed or too large body"}, 401: {"description": "Not signed in"},
               404: {"description": "No such link of yours"}},
)
async def put_share(share_id: Annotated[str, Path(description="Id of the share link to update")], request: Request) -> dict:
    """The creator saves an edited plan or assessment behind the same link; anyone else gets 404 (and can make a new link)."""
    body = await request.json()
    if not _ID.match(share_id) or not isinstance(body, dict) or not isinstance(body.get("body"), dict):
        return JSONResponse({"error": "send {body}"}, status_code=400)
    try:
        out = shares.update(share_id, body["body"], _user(request)[0])
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return out if out else JSONResponse({"error": "no such link of yours"}, status_code=404)


@router.delete(
    "/shares/{share_id}",
    summary="Delete a share link",
    description="""End a share link now. Returns `{"deleted": "<id>"}`.
The creator can delete their own links; an admin can delete any.
**Who:** planner (creator) or admin.
**Errors:** 401 not signed in; 404 not your link or unknown id.

Full guide: docs/api/shares.md""",
    responses={401: {"description": "Not signed in"}, 404: {"description": "No such link of yours"}},
)
def delete_share(share_id: Annotated[str, Path(description="Id of the share link to delete")], request: Request) -> dict:
    who, admin = _user(request)
    if not (_ID.match(share_id) and shares.delete(share_id, who, admin)):
        return JSONResponse({"error": "no such link of yours"}, status_code=404)
    return {"deleted": share_id}
