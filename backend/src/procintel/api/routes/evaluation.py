"""The Evaluation page (procintel.learning.overview): quality over time, comparisons, prediction models; queueing an
evaluation run (admins); the labelling queue (procintel.learning.labelling). Promoting or discarding a shadow and activating a prompt use their own routes (shadows, prompts)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from procintel.api import access, security
from procintel.auth import service
from procintel.jobs import store as jobs_store
from procintel.learning import labelling, overview

router = APIRouter()


class EvaluationRun(BaseModel):
    answers: bool = Field(default=False, description="false: measure search quality only (about a minute); true: answers too (about 10 minutes, and model calls)")


@router.get(
    "/evaluation",
    summary="Show quality over time",
    description="""**Who:** admin. No input.

Returns `quality` (one row per evaluation run: search precision and recall, answer support, refused traps),
`comparisons` (shadows, prompts, models tried) and `models` (prediction-model `retrains` and `driftChecks`).

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/evaluation.md""",
)
def get_evaluation() -> dict:
    return overview.page()


@router.post(
    "/evaluation/run",
    dependencies=[Depends(security.require("admin"))],
    summary="Start an evaluation run",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

`answers: false` measures search quality only (about a minute); `true` also checks answers (about 10 minutes, uses model calls).
Returns `queued` (job id) and `note`; `queued` is null if an evaluation is already waiting or running.

**Errors:** 403 caller not allowed.

Full guide: docs/api/evaluation.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}},
)
def post_run(req: EvaluationRun, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("starting an evaluation")
    what = "full evaluation (search and answers)" if req.answers else "search-quality evaluation"
    jid = jobs_store.enqueue("evaluate", f"{what}, requested", {"answers": req.answers})
    return {"queued": jid, "note": None if jid else "an evaluation is already waiting or running"}


class JudgeLabel(BaseModel):
    qid: str = Field(description="The evaluation question id, e.g. q15")
    chunkId: str = Field(description="The passage id, e.g. 40112523:53")
    relevant: bool = Field(description="true if the passage helps answer the question, false if it does not")


class SentenceLabel(BaseModel):
    key: str = Field(description="The sentence key from the labelling queue: question id, then the sentence")
    supported: bool = Field(description="true if the cited passages support the sentence, false if they do not")


class NewQuestion(BaseModel):
    question: str = Field(description="The question to add to the evaluation set")
    answerable: bool = Field(description="true if the reports should be able to answer it, false for a question that should be refused")
    note: str | None = Field(default=None, description="Optional remark for the reviewers")


def _by(request: Request) -> str | None:
    user = getattr(request.state, "user", None)
    return service.pseudonym(user["username"]) if user else None


@router.get(
    "/evaluation/labelling",
    summary="Show the labelling queue",
    description="""**Who:** admin. No input.

Returns passages the judge model rated (`judge.items`), answer sentences whose support two judges disagreed on (`sentences.items`),
and refused user `questions` that could join the evaluation set.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/evaluation.md""",
)
def get_labelling() -> dict:
    return labelling.queue()


@router.post(
    "/evaluation/labels/judge",
    summary="Label a passage as relevant or not",
    description="""**Who:** admin. Records a person's decision (`relevant`) for question `qid` and passage `chunkId`, under a pseudonymous id.

Returns the labelling queue after the change.

**Errors:** 404 unknown question or passage.

Full guide: docs/api/evaluation.md""",
    responses={404: {"description": "Unknown question or passage."}},
)
def post_judge_label(req: JudgeLabel, request: Request) -> dict:
    try:
        labelling.label_judgment(req.qid, req.chunkId, req.relevant, _by(request))
    except KeyError as e:
        return JSONResponse({"error": str(e)}, status_code=404)
    return labelling.queue()


@router.post(
    "/evaluation/labels/sentence",
    summary="Label an answer sentence as supported or not",
    description="""**Who:** admin. Records whether the sentence identified by `key` (taken from the queue) is `supported` by its citations, under a pseudonymous id.

Returns the labelling queue after the change.

**Errors:** 404 unknown key.

Full guide: docs/api/evaluation.md""",
    responses={404: {"description": "Unknown sentence key."}},
)
def post_sentence_label(req: SentenceLabel, request: Request) -> dict:
    try:
        labelling.label_sentence(req.key, req.supported, _by(request))
    except KeyError as e:
        return JSONResponse({"error": str(e)}, status_code=404)
    return labelling.queue()


@router.post(
    "/evaluation/questions",
    summary="Add a question to the evaluation set",
    description="""**Who:** admin. Adds `question` with `answerable` (should it be answered or refused) and an optional `note`.

Returns `added` (the new row) plus the labelling queue.

**Errors:** 400 empty question or already in the set.

Full guide: docs/api/evaluation.md""",
    responses={400: {"description": "The question is empty or already in the evaluation set."}},
)
def post_question(req: NewQuestion) -> dict:
    try:
        row = labelling.add_question(req.question, req.answerable, req.note)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"added": row, **labelling.queue()}
