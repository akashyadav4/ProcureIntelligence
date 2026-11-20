"""The Debugging tab's engine (procintel.debugrun): the document's stages on a real upload and a real corpus report, a
question asked of it, pause and step, and the isolation promise: a run writes only inside its own folder. No model is
configured here, so the runs take the app's no-model paths (keywords only, quoted sentences)."""
from __future__ import annotations

import hashlib
from pathlib import Path

import duckdb
import pytest

from procintel.core import paths
from procintel.debugrun import engine, runs, store, textcompare
from procintel.debugrun.stages import QUESTION_STAGES, STAGES
from procintel.ingestion import supervision

FIXTURES = Path(__file__).parent / "fixtures"
ISR_ID = "isr-P105680"


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    """A data folder of our own with a one-report corpus (an ISR's World Bank text, no PDF), so the "real" database the
    isolation test checks is this one, never data/."""
    monkeypatch.setattr(paths, "DATA_DIR", tmp_path)
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "procintel.duckdb")
    for var in ("PROCINTEL_DECIDE_API_BASE", "PROCINTEL_EMBED_MODEL", "PROCINTEL_VISION_MODEL", "PROCINTEL_CHUNKER",
                "PROCINTEL_LLM_MODEL", "PROCINTEL_BATCH_MODEL"):
        monkeypatch.delenv(var, raising=False)
    con = duckdb.connect(str(tmp_path / "procintel.duckdb"))
    con.execute("CREATE TABLE documents (doc_id VARCHAR, project_id VARCHAR, doc_type VARCHAR, doc_date DATE, "
                "title VARCHAR, pdf_url VARCHAR, txt_url VARCHAR, text VARCHAR)")
    con.execute("INSERT INTO documents VALUES (?, 'P105680', ?, DATE '2026-04-07', 'ISR P105680', NULL, NULL, ?)",
                [ISR_ID, supervision.ISR_TYPE, (FIXTURES / "isr_P105680.txt").read_text()])
    con.close()
    return tmp_path


DOCUMENT = [s.id for s in STAGES if s.part == "document"]


def _run_to_end(run_id: str, part: str = "document") -> None:
    """Play a run's part and wait for its worker thread to finish."""
    engine.play(run_id, part)
    engine._workers[run_id]._thread.join(120)


def _status(run_id: str) -> dict[str, str]:
    return {s["id"]: s["status"] for s in runs.view(run_id)["stages"]}


def _fingerprint(folder: Path) -> dict[str, str]:
    """Every file outside the debug sandbox, with a hash of its bytes."""
    return {str(p.relative_to(folder)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in folder.rglob("*") if p.is_file() and "debug" not in p.relative_to(folder).parts}


def test_upload_runs_every_document_stage(data_dir):
    run_id = runs.from_upload("icr_financing_page.pdf", (FIXTURES / "icr_financing_page.pdf").read_bytes())
    _run_to_end(run_id)

    view = runs.view(run_id)
    assert view["status"] == "done", view
    assert all(_status(run_id)[s] == "done" for s in DOCUMENT)
    assert all(_status(run_id)[s] == "waiting" for s in QUESTION_STAGES)     # the question part waits for a question
    by_id = {s["id"]: s for s in view["stages"]}
    assert by_id["source"]["summary"]["pages"] == 1
    assert by_id["extract"]["params"]["pages joined with"].startswith("blank lines")
    assert by_id["tables"]["summary"]["tables"] >= 1                      # the financing table on that page
    table = store.all_items(run_id, "tables")[0]
    assert table["bbox"] and table["rows"]                                # drawable, with its rows
    passages = store.all_items(run_id, "chunking")
    assert passages and all("page" in p and "seq" in p for p in passages)


def test_a_question_runs_the_question_stages_on_this_document_only(data_dir):
    run_id = runs.from_corpus(ISR_ID)
    with pytest.raises(ValueError):                                       # not before the document is indexed
        runs.ask(run_id, "What are the key issues?")
    _run_to_end(run_id)
    by_id = {s["id"]: s for s in runs.view(run_id)["stages"]}
    assert "skipped" in by_id["embedding"]["summary"] and by_id["index"]["summary"]["passages indexed"] > 0

    runs.ask(run_id, "How was the procurement rating of the Matanza-Riachuelo project?")
    engine._workers[run_id]._thread.join(120)
    assert all(_status(run_id)[s] == "done" for s in QUESTION_STAGES), _status(run_id)
    by_id = {s["id"]: s for s in runs.view(run_id)["stages"]}
    retrieval = store.all_items(run_id, "retrieval")
    assert retrieval[0]["bm25"] and retrieval[0]["vector"] is None        # keywords only without an embedding model
    assert by_id["evidence"]["summary"]["decided by"].startswith("shared words")
    assert "skipped" in by_id["model"]["summary"]                          # no answer model: quoted sentences instead
    prompt = store.all_items(run_id, "prompt")[0]
    assert prompt["user"].startswith("Passages:\n") and prompt["user"].endswith("Matanza-Riachuelo project?")
    assert by_id["evidence"]["summary"]["kept"] == len(prompt["numbered"])  # the prompt numbers exactly the evidence

    engine.reset(run_id)
    assert runs.view(run_id)["question"] is None


def test_corpus_report_uses_the_world_bank_text_and_the_isr_chunker(data_dir):
    run_id = runs.from_corpus(ISR_ID)
    _run_to_end(run_id)

    by_id = {s["id"]: s for s in runs.view(run_id)["stages"]}
    assert by_id["identify"]["summary"]["document type used"] == supervision.ISR_TYPE
    assert by_id["extract"]["summary"]["pages the chunker sees"] > 1      # form feeds kept: page by page
    assert by_id["tables"]["summary"] == {"skipped": "no PDF to read tables from"}
    assert by_id["chunking"]["params"]["chunker"].startswith("ISR chunker")
    assert by_id["chunking"]["summary"]["passages"] > 0


def test_a_run_writes_only_inside_its_own_folder(data_dir):
    before = _fingerprint(data_dir)
    for run_id in (runs.from_corpus(ISR_ID),
                   runs.from_upload("a.pdf", (FIXTURES / "icr_financing_page.pdf").read_bytes())):
        _run_to_end(run_id)
        assert runs.view(run_id)["status"] == "done"
    assert _fingerprint(data_dir) == before                               # corpus database and every other file as before
    assert not (data_dir / "jobs.duckdb").exists() and not (data_dir / "pipeline.duckdb").exists()


def test_step_runs_one_stage_then_pauses_and_reset_forgets(data_dir):
    run_id = runs.from_corpus(ISR_ID)
    engine.step(run_id)
    worker = engine._workers[run_id]
    for _ in range(200):                                                  # until the worker waits at its checkpoint
        if store.get_meta(run_id)["status"] == "paused":
            break
        worker._thread.join(0.05)
    done = [s["id"] for s in runs.view(run_id)["stages"] if s["status"] == "done"]
    assert done == ["source"]
    assert runs.view(run_id)["status"] == "paused"

    engine.reset(run_id)
    view = runs.view(run_id)
    assert view["status"] == "ready" and all(s["status"] == "waiting" for s in view["stages"])
    assert (store.run_dir(run_id) / "run.duckdb").exists()                # the run itself stays


def test_run_ids_cannot_reach_outside_the_sandbox(data_dir):
    for bad in ("../procintel", "..", "/etc/passwd", "20261119-143005-zzzzzz"):
        with pytest.raises(ValueError):
            store.run_dir(bad)
        assert not store.exists(bad)


def test_text_measures():
    assert textcompare.similarity("The cost  rose.", "the COST rose") == 1.0
    per_page, overall = textcompare.page_similarity(["a b c", "d e"], ["a b c"])
    assert per_page == [1.0, None] and 0 < overall < 1                    # a page missing on one side lowers the total
    agree = textcompare.chunk_agreement([("4.1·1", "x y z"), ("9", "q")], [("4.1·1", "x y z"), ("4.2·1", "w")])
    assert agree["agreeing"] == 1 and agree["agreement"] == 0.5
    assert agree["only_in_bank"] == ["4.2·1"] and agree["only_in_ours"] == ["9"]


def test_the_debug_routes_need_the_admin_role():
    from procintel.api.routes import ROUTERS, debug
    assert (debug.router, "admin") in ROUTERS
