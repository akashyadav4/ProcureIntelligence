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

from fastapi import APIRouter, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

from procintel.debugrun import corpus, engine, pdfview, runs, store
from procintel.debugrun.stages import BY_ID

router = APIRouter(prefix="/debug")
MAX_PAGE = 500     # items returned at most per request


def _missing(run_id: str) -> JSONResponse | None:
    """A 404 response when the id is not a run, else None."""
    return None if store.exists(run_id) else JSONResponse({"error": "no such run"}, status_code=404)


@router.get("/stages")
def get_stages() -> dict:
    return {"stages": runs.stage_definitions()}


@router.get("/corpus")
def get_corpus(q: str = "", limit: int = corpus.SEARCH_LIMIT) -> dict:
    return {"reports": corpus.search(q, max(1, min(limit, 200)))}


@router.get("/runs")
def get_runs() -> dict:
    return {"runs": store.list_runs()}


@router.post("/runs")
async def post_run(file: UploadFile) -> dict:
    content = await file.read(runs.MAX_BYTES + 1)
    try:
        run_id = runs.from_upload(file.filename or "upload.pdf", content)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return runs.view(run_id)


class CorpusPick(BaseModel):
    doc_id: str


@router.post("/runs/corpus")
def post_corpus_run(body: CorpusPick) -> dict:
    try:
        run_id = runs.from_corpus(body.doc_id)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=404)
    return runs.view(run_id)


@router.get("/runs/{run_id}")
def get_run(run_id: str) -> dict:
    return _missing(run_id) or runs.view(run_id)


class Question(BaseModel):
    question: str


# declared before the controls below, whose "/runs/{run_id}/{action}" would otherwise take "ask" as an action
@router.post("/runs/{run_id}/ask")
def ask(run_id: str, body: Question) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    try:
        runs.ask(run_id, body.question)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return runs.view(run_id)


@router.post("/runs/{run_id}/{action}")
def control(run_id: str, action: str) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    part = runs.current_part(run_id)
    actions = {"play": lambda r: engine.play(r, part), "step": lambda r: engine.step(r, part),
               "pause": engine.pause, "reset": engine.reset}
    if action not in actions:
        return JSONResponse({"error": f"unknown action {action!r}; one of {sorted(actions)}"}, status_code=400)
    actions[action](run_id)
    return runs.view(run_id)


@router.delete("/runs/{run_id}")
def delete_run(run_id: str) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    engine.delete(run_id)
    return {"deleted": run_id}


@router.get("/runs/{run_id}/stages/{stage}/items")
def get_items(run_id: str, stage: str, offset: int = 0, limit: int = 100) -> dict:
    if (bad := _missing(run_id)) is not None:
        return bad
    if stage not in BY_ID:
        return JSONResponse({"error": f"no stage {stage!r}"}, status_code=404)
    items, total = store.get_items(run_id, stage, max(0, offset), max(1, min(limit, MAX_PAGE)))
    return {"items": items, "total": total, "offset": offset}


@router.get("/runs/{run_id}/pages/{page}.png")
def get_page(run_id: str, page: int):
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


@router.get("/runs/{run_id}/figures/{n}.png")
def get_figure(run_id: str, n: int):
    if (bad := _missing(run_id)) is not None:
        return bad
    f = store.run_dir(run_id) / "figures" / f"{n}.png"
    return FileResponse(f, media_type="image/png") if f.exists() else JSONResponse({"error": "no such figure"},
                                                                                   status_code=404)
