"""Cited answers to free-text questions."""
from __future__ import annotations

import json
import time
from typing import Annotated

from fastapi import APIRouter, Path, Request
from fastapi.responses import JSONResponse, StreamingResponse

from procintel.answering.answer import ask as run_ask, ask_events, citation
from procintel.api import security
from procintel.api.schemas import AskRequest, AskResponse
from procintel.api.state import state
from procintel.auth import service
from procintel.learning import feedback

router = APIRouter()


@router.post(
    "/ask",
    response_model=AskResponse,
    summary="Ask a question and get a cited answer",
    description="""Answer a free-text question from the indexed reports, one sentence at a time, each checked against its evidence.
Returns `answer` (sentences with citation positions), `citations` (report, section, quote, link), `unsupported`,
`fallback` (a general answer when no passage supports one), `meta` (caveats, `responseId`) and `provenance`.
`countryCode` and `procGroup` optionally narrow the search.
**Who:** planner.
**Errors:** 400 invalid request (for example no `question`); 401 not signed in.

Full guide: docs/api/ask.md""",
    responses={400: {"description": "Invalid request, for example a missing question"},
               401: {"description": "Not signed in"}},
)
def post_ask(req: AskRequest, request: Request) -> dict:
    started = time.monotonic()
    out = run_ask(state().retriever, req.question, req.countryCode, req.procGroup)
    feedback.log_response("ask", req.model_dump(), out, user_id=service.pseudonym(security.user_of(request)),
                          duration_ms=round((time.monotonic() - started) * 1000))
    return out


@router.post(
    "/ask/stream",
    summary="Ask a question and watch the answer form",
    description="""The same question as `/ask`, sent as server-sent events (`text/event-stream`) while the answer is made.
Events show the stages, the evidence found and each checked sentence; the last event, `done`, carries the same `result` `/ask` returns.
A failure ends the stream with an `error` event instead of an HTTP error.
**Who:** planner.
**Errors:** 400 invalid request; 401 not signed in.

Full guide: docs/api/ask.md""",
    responses={400: {"description": "Invalid request, for example a missing question"},
               401: {"description": "Not signed in"}},
)
def post_ask_stream(req: AskRequest, request: Request) -> StreamingResponse:
    """/ask as server-sent events: the stages, the evidence found and each checked sentence as they exist, then the
    same answer /ask returns (procintel.answering.answer.ask_events). A failure ends the stream with an error event."""
    user = service.pseudonym(security.user_of(request))
    started = time.monotonic()

    def events():
        try:
            for ev in ask_events(state().retriever, req.question, req.countryCode, req.procGroup):
                if ev["type"] == "done":
                    feedback.log_response("ask", req.model_dump(), ev["result"], user_id=user,
                                          duration_ms=round((time.monotonic() - started) * 1000))
                    ev = {**ev, "result": AskResponse(**ev["result"]).model_dump()}
                yield f"data: {json.dumps(ev)}\n\n"
        except Exception as e:  # the page shows the message and can retry
            yield f"data: {json.dumps({'type': 'error', 'message': f'{type(e).__name__}: {e}'[:300]})}\n\n"

    # no-transform and X-Accel-Buffering: proxies (Cloudflare, nginx) must pass each event on at once, not collect them
    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})


@router.get(
    "/passages/{chunk_id}",
    summary="Read a cited passage in full",
    description="""Fetch one passage by its id (the `id` of a citation in an answer), in full.
Returns the passage text with its report (`docId`, `docType`), section and a link to the report.
**Who:** planner.
**Errors:** 401 not signed in; 404 unknown passage id.

Full guide: docs/api/ask.md""",
    responses={401: {"description": "Not signed in"}, 404: {"description": "No passage with this id"}},
)
def get_passage(chunk_id: Annotated[str, Path(description="Passage id, as given in a citation, for example 40110921:72")]) -> dict:
    """One passage by its id (a citation's id), with its report, section and link: what an answer cites, in full."""
    hit = state().retriever.passage(chunk_id)
    if hit is None:
        return JSONResponse({"error": f"no passage {chunk_id}"}, status_code=404)
    return citation(hit)
