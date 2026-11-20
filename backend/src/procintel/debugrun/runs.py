"""Creating debug runs and describing them for the Debugging tab: the two ways in, and one call that returns a run's
whole state (its description, status, and every stage with its result so far)."""
from __future__ import annotations

from procintel.debugrun import corpus, engine, store
from procintel.debugrun.stages import QUESTION_STAGES, STAGES

MAX_BYTES = 50 * 1024 * 1024    # the same limit as uploads (procintel.intake.extract.MAX_BYTES)


def from_upload(filename: str, content: bytes) -> str:
    """A run for an uploaded PDF; returns its id."""
    if not content.startswith(b"%PDF"):
        raise ValueError("not a PDF file")
    if len(content) > MAX_BYTES:
        raise ValueError(f"the file is larger than {MAX_BYTES // 2**20} MB")
    run_id = store.create({"way": "upload", "filename": filename})
    (store.run_dir(run_id) / "source.pdf").write_bytes(content)
    return run_id


def from_corpus(doc_id: str) -> str:
    """A run for a report already in the corpus; its text and PDF are copied in by the Source stage."""
    doc = corpus.get(doc_id)
    if doc is None:
        raise ValueError(f"no report {doc_id} in the corpus")
    return store.create({"way": "corpus", "doc_id": doc_id, "filename": f"{doc_id}.pdf", "title": doc["title"]})


def current_part(run_id: str) -> str:
    """The part Play and Step act on: the question's once one has been asked, the document's before."""
    return "question" if store.get_meta(run_id).get("question") else "document"


def ask(run_id: str, question: str) -> None:
    """Ask a question of the run's document: the question stages start over with it. The document's stages must all
    be done first, since the question is searched in the index they build."""
    question = question.strip()
    if not question:
        raise ValueError("type a question first")
    done = store.stages(run_id)
    missing = [s.name for s in STAGES if s.part == "document" and done.get(s.id, {}).get("status") != "done"]
    if missing:
        raise ValueError(f"run the document's stages first (not done: {', '.join(missing)})")
    if engine.status(run_id) == "running":
        raise ValueError("the run is still working; pause or wait for it first")
    store.clear_stages(run_id, QUESTION_STAGES)
    store.set_meta(run_id, {"question": question})
    engine.play(run_id, "question")


def stage_definitions() -> list[dict]:
    """The stages in order, for drawing the canvas before anything has run."""
    return [{"id": s.id, "name": s.name, "part": s.part, "does": s.does, "number": i + 1}
            for i, s in enumerate(STAGES)]


# what each stage's result is shown with: the large fields stay in the items, fetched page by page
_META_SHOWN = ("run_id", "created", "way", "filename", "doc_id", "title", "project_id", "matched_doc_id", "error", "question",
               "doc_type", "classified_as", "has_pdf", "bank_text", "page_sizes")


def view(run_id: str) -> dict:
    """A run's description, status and every stage (definition plus result so far)."""
    meta = store.get_meta(run_id)
    results = store.stages(run_id)
    return {
        **{k: meta.get(k) for k in _META_SHOWN},
        "status": engine.status(run_id),
        "stages": [{**d, **results.get(d["id"], {"status": "waiting"})} for d in stage_definitions()],
    }
