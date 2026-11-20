"""The sandbox of a debug run: everything a run reads or produces lives in its own folder.

    <data dir>/debug/<run id>/
        run.duckdb      meta (what the run is), stage (status, settings, summary of each stage), item (each stage's
                        outputs, one row per page / table / figure / passage), plus any working tables a stage needs
        source.pdf      the document being inspected
        bank.txt        the World Bank's own text of a corpus report (when there is one)
        pages/<n>.png   page pictures, drawn on demand
        figures/<n>.png figures cut out of the PDF

Deleting a run deletes its folder. Nothing here writes outside it.

DuckDB allows one writer per file, and the run's worker thread writes while API requests read, so every access opens
its own short-lived connection under a per-run lock.
"""
from __future__ import annotations

import json
import re
import shutil
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

import duckdb

from procintel.core import paths

RUN_ID = re.compile(r"^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$")   # e.g. 20261119-143005-a1b2c3: sortable and unguessable enough
STAGE_FIELDS = {"status", "started", "ended", "params", "summary", "error", "progress"}

_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def root() -> Path:
    """Where all runs live. Read at call time, so tests (and a changed data folder) take effect."""
    return paths.DATA_DIR / "debug"


def run_dir(run_id: str) -> Path:
    """The run's folder. Refuses anything that is not a run id, so a request can never reach outside the sandbox."""
    if not RUN_ID.match(run_id or ""):
        raise ValueError(f"not a run id: {run_id!r}")
    return root() / run_id


def exists(run_id: str) -> bool:
    try:
        return (run_dir(run_id) / "run.duckdb").exists()
    except ValueError:
        return False


def _lock(run_id: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(run_id, threading.Lock())


@contextmanager
def connect(run_id: str) -> Iterator[duckdb.DuckDBPyConnection]:
    """A connection to the run's database, held under the run's lock and closed afterwards."""
    with _lock(run_id):
        con = duckdb.connect(str(run_dir(run_id) / "run.duckdb"))
        try:
            yield con
        finally:
            con.close()


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


# --- creating and removing runs ----------------------------------------------------------------------------------

def create(meta: dict[str, Any]) -> str:
    """A new, empty run with the given description (way in, file name, ...); returns its id."""
    run_id = f"{_now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:6]}"
    d = run_dir(run_id)
    (d / "pages").mkdir(parents=True)
    (d / "figures").mkdir()
    with connect(run_id) as con:
        con.execute("CREATE TABLE meta (key VARCHAR PRIMARY KEY, value VARCHAR)")
        con.execute("""CREATE TABLE stage (stage VARCHAR PRIMARY KEY, status VARCHAR, started TIMESTAMP,
                       ended TIMESTAMP, params VARCHAR, summary VARCHAR, error VARCHAR, progress VARCHAR)""")
        con.execute("CREATE TABLE item (stage VARCHAR, n INTEGER, value VARCHAR)")
    set_meta(run_id, {**meta, "run_id": run_id, "created": _now().isoformat(timespec="seconds"), "status": "ready"})
    return run_id


def delete(run_id: str) -> None:
    shutil.rmtree(run_dir(run_id), ignore_errors=True)
    with _locks_guard:
        _locks.pop(run_id, None)


def list_runs() -> list[dict]:
    """Every run's description, newest first."""
    if not root().exists():
        return []
    out = []
    for d in sorted(root().iterdir(), reverse=True):
        if RUN_ID.match(d.name) and (d / "run.duckdb").exists():
            out.append(get_meta(d.name))
    return out


# --- meta: what the run is ---------------------------------------------------------------------------------------

def set_meta(run_id: str, values: dict[str, Any]) -> None:
    with connect(run_id) as con:
        for k, v in values.items():
            con.execute("INSERT OR REPLACE INTO meta VALUES (?, ?)", [k, json.dumps(v)])


def get_meta(run_id: str) -> dict[str, Any]:
    with connect(run_id) as con:
        return {k: json.loads(v) for k, v in con.execute("SELECT key, value FROM meta").fetchall()}


# --- stages: status, settings and summary of each step -----------------------------------------------------------

def set_stage(run_id: str, stage: str, **fields: Any) -> None:
    """Update a stage's row (status, started, ended, params, summary, error, progress); dicts are stored as JSON."""
    unknown = set(fields) - STAGE_FIELDS
    if unknown:
        raise ValueError(f"not stage fields: {sorted(unknown)}")
    cols = {k: (json.dumps(v) if isinstance(v, (dict, list)) else v) for k, v in fields.items()}
    with connect(run_id) as con:
        con.execute("INSERT INTO stage (stage) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM stage WHERE stage = ?)",
                    [stage, stage])
        for k, v in cols.items():
            con.execute(f"UPDATE stage SET {k} = ? WHERE stage = ?", [v, stage])


def stages(run_id: str) -> dict[str, dict]:
    """stage id -> {status, started, ended, ms, params, summary, error, progress}."""
    with connect(run_id) as con:
        rows = con.execute("SELECT stage, status, started, ended, params, summary, error, progress FROM stage").fetchall()
    out = {}
    for stage, status, started, ended, params, summary, error, progress in rows:
        out[stage] = {
            "status": status,
            "started": started.isoformat(timespec="seconds") if started else None,
            "ms": int((ended - started).total_seconds() * 1000) if started and ended else None,
            "params": json.loads(params) if params else None,
            "summary": json.loads(summary) if summary else None,
            "error": error,
            "progress": json.loads(progress) if progress else None,
        }
    return out


def clear_stages(run_id: str, stage_ids: list[str] | None = None) -> None:
    """Forget stages' results: every stage (Reset; the run's source document stays), or only the given ones (a new
    question clears the question stages and keeps the document's)."""
    with connect(run_id) as con:
        if stage_ids is None:
            con.execute("DELETE FROM stage")
            con.execute("DELETE FROM item")
        else:
            con.execute("DELETE FROM stage WHERE stage IN (SELECT unnest(?))", [stage_ids])
            con.execute("DELETE FROM item WHERE stage IN (SELECT unnest(?))", [stage_ids])
    if stage_ids is None:
        for sub in ("pages", "figures"):
            for f in (run_dir(run_id) / sub).glob("*.png"):
                f.unlink()


# --- items: what each stage produced ----------------------------------------------------------------------------

def put_items(run_id: str, stage: str, items: list[dict]) -> None:
    """Replace a stage's outputs."""
    with connect(run_id) as con:
        con.execute("DELETE FROM item WHERE stage = ?", [stage])
        if items:   # executemany refuses an empty list
            con.executemany("INSERT INTO item VALUES (?, ?, ?)",
                            [(stage, i, json.dumps(v)) for i, v in enumerate(items)])


def get_items(run_id: str, stage: str, offset: int = 0, limit: int = 100) -> tuple[list[dict], int]:
    """(a page of a stage's outputs, how many there are in all)."""
    with connect(run_id) as con:
        total = con.execute("SELECT count(*) FROM item WHERE stage = ?", [stage]).fetchone()[0]
        rows = con.execute("SELECT value FROM item WHERE stage = ? ORDER BY n LIMIT ? OFFSET ?",
                           [stage, limit, offset]).fetchall()
    return [json.loads(v) for (v,) in rows], total


def all_items(run_id: str, stage: str) -> list[dict]:
    """Every output of a stage, for a later stage that builds on it."""
    return get_items(run_id, stage, 0, 10**9)[0]
