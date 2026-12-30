"""Chat: the PRISM API contract, v0.5. Conversations, a streamed answer, feedback and the evidence behind an answer."""
from __future__ import annotations

import json
import logging
from typing import Literal

from fastapi import Query, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from procintel.api.routes.workspace.base import router as make_router, user
from procintel.chat import agent, store
from procintel.core import gateway
from procintel.workspace import store as records

router = make_router("Search and Chat")
log = logging.getLogger("uvicorn.error")


class Context(BaseModel):
    plan_id: str | None = Field(None, max_length=100)
    document_id: str | None = Field(None, max_length=100)
    answer_id: str | None = Field(None, max_length=100)


class MessageCreate(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    language: str = Field("en", max_length=20)
    context: Context = Field(default_factory=Context)
    output: Literal["auto", "text", "table", "chart", "map", "graph"] = "auto"


class Feedback(BaseModel):
    value: Literal["helpful", "not_helpful"]
    comment: str | None = Field(None, max_length=2000)


@router.get("/assistant/conversations", summary="My conversations", description="**Who:** planner.")
def conversations(request: Request, cursor: str | None = Query(None, max_length=50), limit: int = Query(20, ge=1, le=100)):
    return store.listing(user(request), cursor, limit)


@router.post("/assistant/conversations", status_code=201, summary="Start a conversation", description="**Who:** planner.")
def create(request: Request):
    return store.create(user(request))


@router.get("/assistant/conversations/{conversation_id}", summary="A conversation and its messages",
            description="**Who:** planner.")
def conversation(request: Request, conversation_id: str):
    found = store.get(user(request), conversation_id)
    return {"conversation": store.conversation(found), "messages": store.messages(user(request), conversation_id)}


def _event(name: str, data: dict) -> str:
    return f"event: {name}\ndata: {json.dumps(data, default=str)}\n\n"


def _about(owner: str, plan_id: str | None) -> str:
    if not plan_id:
        return ""
    plan = records.get("plan", owner, plan_id, "plan")
    return json.dumps({k: plan.get(k) for k in ("name", "country", "sector", "project_id", "method", "step", "target_date")})


def _reply(owner: str, conversation_id: str, body: MessageCreate, history: list[dict], about: str):
    try:
        for kind, value in agent.run(body.text, history, about):
            if kind == "status":
                yield _event("status", {"stage": value})
            elif kind == "text":
                yield _event("text", {"text": value})
            else:
                yield _event("message", store.save_turn(owner, conversation_id, body.text, body.output, body.language, value))
    except gateway.GatewayBusy as e:
        log.warning("chat: %s", e)
        yield _event("error", {"code": "gateway_busy", "title": "The AI service is busy",
                               "detail": "The AI service has reached its limit for this minute. Wait a minute, then try again."})
    except gateway.GatewayError as e:     # the reason goes to the log: it can quote the gateway's own reply
        log.warning("chat: %s", e)
        yield _event("error", {"code": "gateway_unavailable", "title": "The AI gateway could not answer",
                               "detail": "PRISM could not reach its AI model. Try again, or ask the person who runs PRISM to "
                                         "check the gateway."})
    except Exception:    # the stream has started, so an error can only be told as an event
        log.exception("chat: the answer failed")
        yield _event("error", {"code": "error", "title": "The answer failed", "detail": "Something went wrong. Try again."})


@router.post("/assistant/conversations/{conversation_id}/messages", summary="Ask, and stream the answer",
             description="Server-sent events: `status`; `text` with each piece of the answer as it is written (a new `status` starts it "
                         "over); then `message` with the finished answer, or `error`. **Who:** planner.")
def send(request: Request, conversation_id: str, body: MessageCreate):
    owner = user(request)
    store.get(owner, conversation_id)
    history = store.messages(owner, conversation_id)
    about = _about(owner, body.context.plan_id)
    return StreamingResponse(_reply(owner, conversation_id, body, history, about), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.put("/assistant/messages/{message_id}/feedback", status_code=204, summary="Mark an answer as helpful or not",
            description="**Who:** planner.")
def feedback(request: Request, message_id: str, body: Feedback):
    store.feedback(user(request), message_id, body.value, body.comment)
    return Response(status_code=204)


@router.get("/evidence/{claim_id}", summary="The sources behind an answer", description="**Who:** planner.")
def evidence(request: Request, claim_id: str):
    return store.evidence(user(request), claim_id)
