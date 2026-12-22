"""One command that brings everything up to date with the World Bank sources and logs what changed.

    python -m procintel.ingestion.refresh                # fetch new listings, then rebuild what depends on them
    python -m procintel.ingestion.refresh --skip-fetch   # rebuild from the data already in the database
    python -m procintel.ingestion.refresh --reload-url http://127.0.0.1:8000/admin/reload   # then load it into the running backend

Steps: ingest (listings re-fetched, existing ICRs kept, document texts cached) → model tables → chunks → embeddings
(new or changed passages only) → tags (same) → ICR/ISR rating check → prediction models (retrained, metrics compared)
→ change-detection state reconciled → evaluation report (retrieval metrics and user feedback; eval/report.md,
eval/history.jsonl). Between refreshes procintel.pipeline applies changes as they are detected; this weekly run is the
reconciliation that rebuilds everything, and its last step logs what it changed as events (no actions queued).
Embedding and tagging are the slow steps and are incremental; the others rebuild in seconds to a minute.
Each run appends a row to table refresh_log with the changes and per-step times. A running backend keeps its old
data in memory until it reloads: pass --reload-url to have the refresh ask it to (scripts/refresh.sh and the weekly refresh job do).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

from procintel.core import db, decide, embed, intake, llm, paths, vector_index
from procintel.datamodel import coverage, history, standard
from procintel.jobs import progress
from procintel.ingestion import chunk, contract_awards, entities, fx, ingest, problem_tag, sectors, source_guard, tables, tag, wgi
from procintel.pipeline import detect
from procintel.prediction import evidence, predict, procurement_rating, ratings

DB_PATH = paths.DB_PATH


class RefreshFailed(SystemExit):
    """Exit status 1 for the command line, carrying the failed step and its error for the background job."""

    def __init__(self, error: str):
        super().__init__(1)
        self.error = error


def snapshot(db_path: Path = DB_PATH) -> dict:
    """What the change log compares: document text hashes, notice ids, project statuses, sizes, model metrics."""
    # The first build on a computer starts with no database file at all, and DuckDB cannot open a missing file read-only: there is
    # nothing to compare yet, so the snapshot is empty.
    con = db.connect(db_path, read_only=True) if db_path.exists() or db.backend() != "duckdb" else None

    def rows(sql: str) -> list:   # a file or a table the first build has not made yet counts as empty
        if con is None:
            return []
        try:
            return con.execute(sql).fetchall()
        except Exception:  # noqa: BLE001 - duckdb's catalog error: the table does not exist yet
            return []
    try:
        docs = {d: hashlib.sha256(t.encode()).hexdigest()[:16] for d, t in rows("SELECT doc_id, text FROM documents")}
        notices = {n for (n,) in rows("SELECT notice_id FROM notices")}
        status = dict(rows("SELECT project_id, coalesce(status, '') FROM projects"))
        labelled = (rows("SELECT count(*) FROM package WHERE tender_to_award_days IS NOT NULL") or [(0,)])[0][0]
        chunks = (rows("SELECT count(*) FROM chunk") or [(0,)])[0][0]
    finally:
        if con is not None:
            con.close()
    bundle = predict.load()
    return {"docs": docs, "notices": notices, "status": status, "labelled_packages": labelled, "chunks": chunks,
            "model": {k: v[0] for k, v in bundle["metrics"].items() if isinstance(v, tuple)} if bundle else {}}


def diff(before: dict, after: dict) -> dict:
    b, a = before["docs"], after["docs"]
    return {
        "documents_added": sorted(set(a) - set(b)),
        "documents_changed": sorted(d for d in set(a) & set(b) if a[d] != b[d]),
        "documents_removed": sorted(set(b) - set(a)),
        "notices_added": len(after["notices"] - before["notices"]),
        "notices_removed": len(before["notices"] - after["notices"]),
        "projects_status_changed": sorted(p for p in set(after["status"]) & set(before["status"])
                                          if after["status"][p] != before["status"][p]),
        "labelled_packages": [before["labelled_packages"], after["labelled_packages"]],
        "chunks": [before["chunks"], after["chunks"]],
        "model_metrics": {k: [before["model"].get(k), after["model"].get(k)] for k in after["model"]},
    }


def run(n_icrs: int = 120, fetch: bool = True, db_path: Path = DB_PATH) -> dict:
    intake.require_on("the refresh")   # data intake switched off (procintel.core.intake): nothing is read or rebuilt
    started = datetime.now(timezone.utc)
    source_guard.take_warnings()   # none left from an earlier run in this process
    before = snapshot(db_path)
    steps: list[tuple[str, float]] = []
    counts: dict[str, int] = {}

    failing: list[str] = []   # the step that is running, so that an error names it
    warnings: list[str] = []  # optional steps that could not run: the refresh goes on without them

    def step(name, fn, optional=False):
        """optional: extra data from a source that may be down (contract awards, governance indicators, exchange rates). When such a
        step fails the refresh goes on with the data it already has and says so in its warnings; every other step ends the refresh."""
        t = time.time()
        print(f"== {name}", flush=True)
        failing[:] = [name]
        try:
            with progress.step(name):   # the job's live step (a no-op on the command line)
                out = fn()
        except Exception as e:  # noqa: BLE001
            if not optional:
                raise
            warnings.append(f"{name}: {type(e).__name__}: {e}")
            print(f"   skipped: {warnings[-1]}", flush=True)
            out = None
        failing.clear()
        steps.append((name, round(time.time() - t, 1)))
        return out

    status, error = "ok", None
    try:
        if fetch:
            step("ingest (fresh listings, keep existing ICRs)", lambda: ingest.run(n_icrs, fresh=True, keep_existing=True))
            # every version of notices and documents (a full listing: a record that is gone is marked removed)
            step("versions kept (notices, documents)", lambda: history.record_db(complete=True, db_path=db_path))
        step("model tables", tables.build)
        if fetch:
            step("contract awards (Finances One)", contract_awards.build, optional=True)
            step("governance indicators (WGI)", wgi.build, optional=True)
        step("chunks", chunk.build)
        if embed.available():
            counts["embedded"] = step("embeddings (new or changed passages)", embed.build)
            counts["packages_embedded"] = step("package description embeddings", embed.build_packages)
            if vector_index.backend() == "qdrant":  # the vector store gets the new vectors before anything searches
                step("vector index (Qdrant)", lambda: [vector_index.sync(k) for k in vector_index.SOURCES])
        if decide.available():
            counts["tagged"] = step("tags (new or changed passages)", tag.build)
        if decide.available() and llm.available():
            counts["problems_tagged"] = step("two-step problem tags (new or changed passages)", problem_tag.build)
        step("supplier firms (entity resolution)", entities.build)
        step("contract-to-report links by sector and time", sectors.build)
        step("ICR / ISR rating check", ratings.build)
        step("ICR procurement rating check", procurement_rating.build)
        step("re-bid and amendment evidence", lambda: evidence.build(evidence.KINDS))
        if fetch:
            step("exchange rates", fx.build, optional=True)
        # source, dates, classification and row hash on every serving row; then what is covered and what is missing
        step("standard columns", lambda: standard.apply_db(db_path=db_path))
        step("coverage report", lambda: coverage.build_db(db_path=db_path))
        step("prediction models", predict.main)
        # the change-detection state learns what this refresh wrote, so the next hourly run does not redo it
        counts["pipeline_reconciled"] = step("change-detection state", lambda: sum(detect.reconcile().values()))
        # retrieval metrics + user feedback; answering every question takes ~10 min, run `evaluate run` for that
        counts["evaluation"] = step("evaluation report (retrieval + feedback)", lambda: _evaluate())
    except Exception as e:  # record the failed step, then re-raise so the command exits non-zero
        status, error = "failed", (f"{failing[0]}: " if failing else "") + f"{type(e).__name__}: {e}"
    after = snapshot(db_path) if status == "ok" else before
    changes = diff(before, after) | counts
    changes["warnings"] = warnings + source_guard.take_warnings()   # what was left out, and why
    con = db.connect(db_path)
    con.execute("""CREATE TABLE IF NOT EXISTS refresh_log (started_at TIMESTAMP, finished_at TIMESTAMP, status VARCHAR,
        fetched BOOLEAN, steps JSON, changes JSON, error VARCHAR)""")
    con.execute("INSERT INTO refresh_log VALUES (?, ?, ?, ?, ?, ?, ?)",
                [started.replace(tzinfo=None), datetime.now(timezone.utc).replace(tzinfo=None), status, fetch,
                 json.dumps(steps), json.dumps(changes), error])
    con.close()
    _print(changes, steps, status, error)
    if error:
        raise RefreshFailed(error)
    return changes


def _evaluate() -> int:
    from procintel.learning import evaluate  # imported here: it loads the retriever, which reads the refreshed tables
    from procintel.answering.retrieve import Retriever
    retriever = Retriever()
    if not retriever.records:   # no report in the data set: there is no search to measure
        return 0
    evaluate.report(retriever, answers=False)
    return 1


def _print(changes: dict, steps: list, status: str, error: str | None) -> None:
    print(f"\nrefresh {status}" + (f": {error}" if error else ""))
    for name, secs in steps:
        print(f"  {secs:7.1f}s  {name}")
    c = changes
    print(f"documents: +{len(c['documents_added'])} changed {len(c['documents_changed'])} removed {len(c['documents_removed'])}; "
          f"notices: +{c['notices_added']} -{c['notices_removed']}; project status changes: {len(c['projects_status_changed'])}")
    print(f"labelled packages {c['labelled_packages'][0]} -> {c['labelled_packages'][1]}; chunks {c['chunks'][0]} -> {c['chunks'][1]}; "
          f"embedded {c.get('embedded', '-')}, tagged {c.get('tagged', '-')}")
    for k, (b, a) in c["model_metrics"].items():
        print(f"  {k:20s} {b if b is None else round(b, 3)} -> {round(a, 3)}")
    for w in c.get("warnings") or []:
        print(f"warning: {w}")
    print("a running backend serves the refreshed data after a reload (--reload-url, or POST /admin/reload) or restart")


def reload_backend(url: str) -> bool:
    """Ask a running backend to load the refreshed data (POST /admin/reload); False if it is not reachable."""
    import urllib.request
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method="POST"), timeout=600) as r:
            print(f"backend reloaded: {json.load(r)}")
            return True
    except Exception as e:  # backend not running or busy: the data is in the database and loads on its next start
        print(f"backend not reloaded ({e}); it will load the refreshed data when it next starts")
        return False


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--icrs", type=int, default=120, help="how many of the newest ICRs to list (already-known ones are kept)")
    ap.add_argument("--skip-fetch", action="store_true", help="rebuild from data already in the database")
    ap.add_argument("--reload-url", help="after the refresh, POST here so a running backend loads the new data")
    a = ap.parse_args()
    try:
        run(a.icrs, fetch=not a.skip_fetch)
    except intake.IntakePaused as e:
        raise SystemExit(str(e))
    if a.reload_url:
        reload_backend(a.reload_url)
