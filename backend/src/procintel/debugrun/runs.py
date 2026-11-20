"""Creating debug runs and describing them for the Debugging tab: the two ways in, and one call that returns a run's
whole state (its description, status, and every stage with its result so far)."""
from __future__ import annotations

from procintel.debugrun import corpus, engine, store
from procintel.debugrun.stages import STAGES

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


def stage_definitions() -> list[dict]:
    """The stages in order, for drawing the canvas before anything has run."""
    return [{"id": s.id, "name": s.name, "part": s.part, "does": s.does, "number": i + 1}
            for i, s in enumerate(STAGES)]


# what each stage's result is shown with: the large fields stay in the items, fetched page by page
_META_SHOWN = ("run_id", "created", "way", "filename", "doc_id", "title", "project_id", "matched_doc_id", "error",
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
