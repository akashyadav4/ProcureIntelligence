"""The Debugging tab (procintel.debugrun): inspect the pipeline on one document, stage by stage, in a sandbox.
Admin only (procintel.api.routes.ROUTERS). Nothing here writes to the corpus, the event log or the job queue.

    GET    /debug/stages                      the stages in order (draws the canvas)
    GET    /debug/corpus?q=                   reports in the corpus, for "pick a corpus report"
    GET    /debug/runs                        every run, newest first
    POST   /debug/runs                        a run for an uploaded PDF (multipart "file")
    POST   /debug/runs/corpus                 a run for a corpus report ({"doc_id": ...})
    GET    /debug/runs/{id}                   the run: status, and each stage's settings, summary and timing
    POST   /debug/runs/{id}/ask               ask a question of the document ({"question": ...}); runs the question stages
    POST   /debug/runs/{id}/play|pause|step|reset     Play and Step act on the current part (the question's once asked)
    DELETE /debug/runs/{id}
    GET    /debug/runs/{id}/stages/{stage}/items?offset=&limit=    a stage's outputs, a page at a time
    GET    /debug/runs/{id}/pages/{n}.png     a picture of page n
    GET    /debug/runs/{id}/figures/{n}.png   figure n as cut out of the PDF
"""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Query, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from procintel.debugrun import corpus, engine, pdfview, runs, store
from procintel.debugrun.stages import BY_ID

router = APIRouter(prefix="/debug")
RunId = Annotated[str, Path(description="Id of the debug run, as returned when it was created.")]
MAX_PAGE = 500     # items returned at most per request


def _missing(run_id: str) -> JSONResponse | None:
    """A 404 response when the id is not a run, else None."""
    return None if store.exists(run_id) else JSONResponse({"error": "no such run"}, status_code=404)


@router.get(
    "/stages",
    summary="List the pipeline stages in order",
    description="""Lists the pipeline stages in the order they run, with their settings, so the Debugging canvas can be drawn.

Returns `stages`, each with its id, label and settings. Reads only; nothing is changed.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
)
def get_stages() -> dict:
    return {"stages": runs.stage_definitions()}


@router.get(
    "/corpus",
    summary="Search corpus reports to debug",
    description="""Searches the reports already in the corpus, for the "pick a corpus report" box.

Returns `reports`, each a report you can start a run on. `q` searches titles (empty lists some); `limit` is clamped to 1 to 200.
Reads only; nothing is changed.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
)
def get_corpus(
    q: Annotated[str, Query(description="Words to look for in report titles; empty lists some reports.")] = "",
    limit: Annotated[int, Query(description="How many reports to return (1 to 200; others are clamped).")] = corpus.SEARCH_LIMIT,
) -> dict:
    return {"reports": corpus.search(q, max(1, min(limit, 200)))}


@router.get(
    "/runs",
    summary="List all debug runs",
    description="""Lists every debug run, newest first.

Returns `runs`, each with its id and status. Reads only; nothing is changed.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
)
def get_runs() -> dict:
    return {"runs": store.list_runs()}


@router.post(
    "/runs",
    summary="Start a debug run on an uploaded PDF",
    description="""Creates a debug run for a PDF you upload (multipart form field `file`). The stages have not run yet; play or step them next.

Returns the run: its status and each stage's settings, summary and timing. Nothing is written to the corpus, the event log or the job queue.

**Errors:** 400 the file is not a PDF or is larger than the upload limit.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        400: {"description": "The file is not a PDF, or is larger than the upload limit."},
    },
)
async def post_run(file: UploadFile) -> dict:
    content = await file.read(runs.MAX_BYTES + 1)
    try:
        run_id = runs.from_upload(file.filename or "upload.pdf", content)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return runs.view(run_id)


class CorpusPick(BaseModel):
    doc_id: str = Field(description="The corpus report id, e.g. 40113045 (see GET /debug/corpus)")


@router.post(
    "/runs/corpus",
    summary="Start a debug run for a corpus report",
    description="""Creates a debug run for a report already in the corpus, given by `doc_id` (see GET /debug/corpus).

Returns the run: its status and each stage's settings, summary and timing. Nothing is written to the corpus, the event log or the job queue.

**Errors:** 404 no report with that `doc_id` in the corpus.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        404: {"description": "No report with that doc_id in the corpus."},
    },
)
def post_corpus_run(body: CorpusPick) -> dict:
    try:
        run_id = runs.from_corpus(body.doc_id)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=404)
    return runs.view(run_id)


@router.get(
    "/runs/{run_id}",
    summary="Show one debug run and its stages",
    description="""Shows one debug run: its status, and each stage's settings, summary and timing.

Reads only; nothing is changed.

**Errors:** 404 unknown run.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        404: {"description": "No run with this id."},
    },
)
def get_run(run_id: RunId) -> dict:
    return _missing(run_id) or runs.view(run_id)


class Question(BaseModel):
    question: str = Field(description="The question to put to this document")


# declared before the controls below, whose "/runs/{run_id}/{action}" would otherwise take "ask" as an action
@router.post(
    "/runs/{run_id}/ask",
    summary="Ask the run's document a question",
    description="""Asks a question of the document in the run and runs the question stages on it.

Send `question`. Returns the run, including the question stages' results. The document's own stages must have run first.

**Errors:** 400 empty question, the document's stages have not all run, or the run is still working; 404 unknown run.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        400: {"description": "No question, the document's stages have not all run, or the run is still working."},
        404: {"description": "No run with this id."},
    },
)
def ask(run_id: RunId, body: Question) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    try:
        runs.ask(run_id, body.question)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return runs.view(run_id)


@router.post(
    "/runs/{run_id}/{action}",
    summary="Play, pause, step or reset a run",
    description="""Controls a run. `action` is one of `play`, `step`, `pause` or `reset`.

Play and step act on the current part: the document's stages, or the question's once a question has been asked. Returns the run after the change.

**Errors:** 400 unknown action; 404 unknown run.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        400: {"description": "The action is not one of play, step, pause or reset."},
        404: {"description": "No run with this id."},
    },
)
def control(run_id: RunId, action: Annotated[str, Path(description="What to do: play, step, pause or reset.")]) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    part = runs.current_part(run_id)
    actions = {"play": lambda r: engine.play(r, part), "step": lambda r: engine.step(r, part),
               "pause": engine.pause, "reset": engine.reset}
    if action not in actions:
        return JSONResponse({"error": f"unknown action {action!r}; one of {sorted(actions)}"}, status_code=400)
    actions[action](run_id)
    return runs.view(run_id)


@router.delete(
    "/runs/{run_id}",
    summary="Delete a debug run",
    description="""Deletes a debug run and its files.

Returns `deleted` with the run id. The corpus itself is not touched.

**Errors:** 404 unknown run.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        404: {"description": "No run with this id."},
    },
)
def delete_run(run_id: RunId) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    engine.delete(run_id)
    return {"deleted": run_id}


@router.get(
    "/runs/{run_id}/stages/{stage}/items",
    summary="Page through one stage's outputs",
    description="""Lists what one stage produced in a run, a page at a time.

Returns `items`, `total` (all items) and `offset`. `limit` is clamped to 1 to 500; what an item holds depends on the stage.
Reads only; nothing is changed.

**Errors:** 404 unknown run or stage.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        404: {"description": "No run with this id, or no stage with this name."},
    },
)
def get_items(
    run_id: RunId,
    stage: Annotated[str, Path(description="Stage id, as listed by GET /debug/stages.")],
    offset: Annotated[int, Query(description="How many items to skip (0 or more).")] = 0,
    limit: Annotated[int, Query(description="How many items to return (1 to 500; others are clamped).")] = 100,
) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    if stage not in BY_ID:
        return JSONResponse({"error": f"no stage {stage!r}"}, status_code=404)
    items, total = store.get_items(run_id, stage, max(0, offset), max(1, min(limit, MAX_PAGE)))
    return {"items": items, "total": total, "offset": offset}


@router.get(
    "/runs/{run_id}/pages/{page}.png",
    summary="Show a picture of one PDF page",
    description="""Returns one page of the run's PDF as a PNG image.

Reads only; the picture is cached under the run.

**Errors:** 404 unknown run, the run has no PDF, or the page is not in the document.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        404: {"description": "No run with this id, the run has no PDF, or the page is not in the document."},
    },
)
def get_page(run_id: RunId, page: Annotated[int, Path(description="Page number in the PDF, as the document counts them.")]):
    if (bad := _missing(run_id)) is not None:
        return bad
    d = store.run_dir(run_id)
    if not (d / "source.pdf").exists():
        return JSONResponse({"error": "this run has no PDF"}, status_code=404)
    try:
        return FileResponse(pdfview.render_page(d / "source.pdf", page, d / "pages" / f"{page}.png"),
                            media_type="image/png")
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=404)


@router.get(
    "/runs/{run_id}/figures/{figure_number}.png",
    summary="Show one figure cut from the PDF",
    description="""Returns the figure with the given number from the run, as cut out of the PDF, as a PNG image.

Reads only; nothing is changed.

**Errors:** 404 unknown run or no such figure.

**Who:** admin (the whole /debug group needs the admin role; no extra address check).

Full guide: docs/api/debug.md""",
    responses={
        404: {"description": "No run with this id, or no figure with this number."},
    },
)
def get_figure(run_id: RunId, figure_number: Annotated[int, Path(description="Figure number within the run.")]):
    if (bad := _missing(run_id)) is not None:
        return bad
    f = store.run_dir(run_id) / "figures" / f"{figure_number}.png"
    return FileResponse(f, media_type="image/png") if f.exists() else JSONResponse({"error": "no such figure"},
                                                                                   status_code=404)
