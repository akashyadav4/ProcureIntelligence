"""Search: the PRISM API contract, v0.5. Results come from the records; the answer above them from the same assistant
as chat, so it needs the AI gateway."""
from __future__ import annotations

import logging
from typing import Literal

from fastapi import Query, Request
from pydantic import BaseModel, Field

from procintel.api.routes.workspace.base import Cursor, router as make_router, user
from procintel.chat import agent, store as chats
from procintel.core import gateway
from procintel.search import keyword
from procintel.workspace import store
from procintel.workspace.errors import Problem

router = make_router("Search and Chat")
log = logging.getLogger("uvicorn.error")


class AnswerRequest(BaseModel):
    q: str = Field(min_length=1, max_length=4000)
    filters: dict[str, str] = Field(default_factory=dict, max_length=12)
    language: str = Field("en", max_length=20)
    output: Literal["auto", "text", "table", "chart", "map", "graph"] = "auto"


@router.get("/search", summary="Search the loaded records", description="**Who:** planner.")
def search(q: str = Query(min_length=1, max_length=500),
           type: Literal["all", "project", "contract", "document", "supplier", "lesson", "person", "country"] = "all",
           country: str | None = None, region: str | None = None, sector: str | None = None, theme: str | None = None,
           practice: str | None = None, procurement_type: str | None = None, method: str | None = None,
           document_type: str | None = None, year: int | None = None, language: str | None = None,
           cursor: str | None = Cursor, limit: int = Query(20, ge=1, le=100)):
    filters = {"country": country, "region": region, "sector": sector, "theme": theme, "practice": practice,
               "procurement_type": procurement_type, "method": method, "document_type": document_type, "year": year,
               "language": language}
    return keyword.search(q, type, filters, cursor, limit)


@router.post("/search/answer", summary="The AI answer above the results", description="**Who:** planner.")
def answer(request: Request, body: AnswerRequest):
    question = body.q
    if body.filters:
        limits = "; ".join(f"{k[:40]}: {v[:100]}" for k, v in body.filters.items())
        question = f"{question}\n(Only consider records that match: {limits})"
    try:
        result = next(value for kind, value in agent.run(question, []) if kind == "answer")
    except gateway.GatewayError as e:    # the reason goes to the log: it can quote the gateway's own reply
        log.warning("search answer: %s", e)
        raise Problem(503, "gateway_unavailable", "The AI gateway could not answer",
                      "PRISM could not reach its AI model. Try again, or ask the person who runs PRISM to check the "
                      "gateway.") from None
    owner, claim, made, note = user(request), None, [], None
    if result["status"] == "answered":
        claim = store.create("claim", owner, {"citations": result["citations"], "checks": chats.CHECKS,
                                              "reason": f"Written by the model from {result['lookups']} lookup(s) on the "
                                                        "loaded records."})["id"]
        made, note = chats.blocks(body.output, result)
    return {"id": claim or store.create("search_answer", owner, {"status": result["status"]})["id"],
            "status": result["status"], "text": result["text"], "language": body.language,
            "citations": result["citations"], "claim_id": claim, "blocks": made, "output_note": note, "follow_ups": []}
