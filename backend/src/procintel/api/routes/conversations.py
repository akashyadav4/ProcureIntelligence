"""Saved conversations (procintel.learning.conversations): list, open, save and delete the signed-in user's own."""
from __future__ import annotations

import re
from typing import Annotated, Any

from fastapi import APIRouter, Path, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from procintel.api import security
from procintel.auth import service
from procintel.learning import conversations

router = APIRouter()
_ID = re.compile(r"^[A-Za-z0-9-]{8,64}$")


class SaveConversation(BaseModel):
    kind: str = Field(description="plan (the planning chat) or ask (Ask)")
    messages: list[dict[str, Any]] = Field(max_length=400, description="The messages in the order they were sent, stored as given (at most 400, 1.5 MB in all)")


def _user(request: Request) -> str:
    return service.pseudonym(security.user_of(request)) or "local"


@router.get(
    "/conversations",
    summary="List saved conversations",
    description="""List the signed-in user's own saved conversations of one kind.
Returns `{"items": [...]}`; each item has an id, a title (taken from the first question) and a message count.
`kind` is `plan` (planning chat) or `ask` (questions); the default is `plan`.
**Who:** planner.
**Errors:** 400 unknown kind; 401 not signed in.

Full guide: docs/api/conversations.md""",
    responses={400: {"description": "Unknown kind"}, 401: {"description": "Not signed in"}},
)
def list_conversations(request: Request, kind: Annotated[str, Query(description="Kind of conversation: plan or ask")] = "plan") -> dict:
    if kind not in conversations.KINDS:
        return JSONResponse({"error": "unknown kind"}, status_code=400)
    return {"items": conversations.listing(_user(request), kind)}


@router.get(
    "/conversations/{conversation_id}",
    summary="Open a saved conversation",
    description="""Return one of the signed-in user's saved conversations with all its messages.
You can only open your own; someone else's id answers like an unknown one.
**Who:** planner.
**Errors:** 401 not signed in; 404 unknown conversation.

Full guide: docs/api/conversations.md""",
    responses={401: {"description": "Not signed in"}, 404: {"description": "Unknown conversation"}},
)
def get_conversation(conversation_id: Annotated[str, Path(description="Conversation id: 8 to 64 letters, digits or dashes")], request: Request):
    c = conversations.get(_user(request), conversation_id) if _ID.match(conversation_id) else None
    return c or JSONResponse({"error": "unknown conversation"}, status_code=404)


@router.put(
    "/conversations/{conversation_id}",
    summary="Save a conversation",
    description="""Create or replace a saved conversation under the given id, from its `kind` (`plan` or `ask`) and its `messages` (at most 400).
Returns the saved conversation. The server keeps the newest 100 per user and kind.
**Who:** planner.
**Errors:** 400 malformed id, unknown kind, empty or too long conversation; 401 not signed in.

Full guide: docs/api/conversations.md""",
    responses={400: {"description": "Bad id, unknown kind, or an empty or too long conversation"},
               401: {"description": "Not signed in"}},
)
def put_conversation(conversation_id: Annotated[str, Path(description="Conversation id you choose: 8 to 64 letters, digits or dashes")], req: SaveConversation, request: Request):
    if not _ID.match(conversation_id):
        return JSONResponse({"error": "bad id"}, status_code=400)
    try:
        return conversations.save(_user(request), conversation_id, req.kind, req.messages)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.delete(
    "/conversations/{conversation_id}",
    summary="Delete a saved conversation",
    description="""Delete one of the signed-in user's saved conversations.
Returns `{"ok": true}` or `{"ok": false}` (whether something was deleted).
**Who:** planner.
**Errors:** 400 malformed id; 401 not signed in.

Full guide: docs/api/conversations.md""",
    responses={400: {"description": "Bad id"}, 401: {"description": "Not signed in"}},
)
def delete_conversation(conversation_id: Annotated[str, Path(description="Id of the conversation to delete")], request: Request):
    return {"ok": conversations.remove(_user(request), conversation_id)} if _ID.match(conversation_id) else JSONResponse({"error": "bad id"}, status_code=400)
