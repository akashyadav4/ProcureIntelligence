"""The sync: copy the serving tables from a data source into the backend's serving store, safely.

    1 check    the source against the serving contract (procintel.datasource.contract); any failure stops here
    2 copy     the contract tables into a new copy of the main database (every other table is kept as it is)
    3 verify   the new copy against the contract, and its row counts against what the source gave
    4 swap     the new copy in (atomic rename; the previous file is kept as <db>.before-sync.duckdb for rollback),
               sync the vector store when it is Qdrant, and reload the backend
    5 log      every run in ops.sync_log: source, as_of, outcome, rows per table, contract counts, step times

A failure at any step leaves the serving store untouched. App state (feedback, jobs, accounts, model trials) lives in
other files or tables the contract does not name, so a sync never changes it. A dry run (the default on the command
line) does steps 1 and the comparison and changes nothing.

Run it as a job (kind "sync") so it never overlaps a refresh: the job worker runs one job at a time.

    python -m procintel.datasource.sync --source parquet            # dry run: what would change
    python -m procintel.datasource.sync --source parquet --apply    # do it (stop the backend first, or use the job)

The serving store must be DuckDB files for now; with PROCINTEL_DB_URL on Postgres the swap is not built yet.
"""
from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

import duckdb

from procintel.core import db, intake, paths
from procintel.datasource import contract
from procintel.datasource.base import DataSource
from procintel.datasource.local import LocalSource
from procintel.datasource.parquet import export

LOG_DDL = """CREATE TABLE IF NOT EXISTS sync_log (id VARCHAR PRIMARY KEY, started_at TIMESTAMP, finished_at TIMESTAMP,
    source VARCHAR, contract VARCHAR, mode VARCHAR, status VARCHAR, as_of TIMESTAMP, contract_counts JSON,
    tables JSON, steps JSON, error VARCHAR)"""


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Log:
    """One sync_log row, written at the start (status running) and updated after every step, so a screen can follow it."""

    def __init__(self, source: str, version: str, mode: str, ops_db: Path):
        self.ops_db = ops_db
        self.row = {"id": uuid.uuid4().hex[:12], "started_at": _now(), "finished_at": None, "source": source,
                    "contract": version, "mode": mode, "status": "running", "as_of": None, "contract_counts": None,
                    "tables": None, "steps": [], "error": None}
        self._write()

    def step(self, name: str, started: float, detail: str = "") -> None:
        self.row["steps"].append({"step": name, "seconds": round(time.time() - started, 2), "detail": detail})
        self._write()

    def finish(self, status: str, error: str | None = None) -> dict:
        self.row.update(status=status, error=error, finished_at=_now())
        self._write()
        return self.as_dict()

    def as_dict(self) -> dict:
        r = dict(self.row)
        for k in ("started_at", "finished_at", "as_of"):
            r[k] = r[k].isoformat() if r[k] else None
        return r

    def _write(self) -> None:
        con = db.connect(self.ops_db)
        try:
            con.execute(LOG_DDL)
            r = self.row
            con.execute("INSERT OR REPLACE INTO sync_log VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        [r["id"], r["started_at"], r["finished_at"], r["source"], r["contract"], r["mode"], r["status"],
                         r["as_of"], json.dumps(r["contract_counts"]), json.dumps(r["tables"]), json.dumps(r["steps"]),
                         r["error"]])
        finally:
            con.close()


def history(limit: int = 20, ops_db: Path | None = None) -> list[dict]:
    """The latest sync runs, newest first."""
    p = ops_db or paths.OPS_DB
    if db.backend() == "duckdb" and not Path(p).exists():
        return []
    con = db.connect(p, read_only=True)
    try:
        if not con.execute("SELECT 1 FROM duckdb_tables() WHERE table_name = 'sync_log'").fetchall():
            return []
        cur = con.execute("SELECT id, started_at::VARCHAR AS started_at, finished_at::VARCHAR AS finished_at, source, "
                          "contract, mode, status, as_of::VARCHAR AS as_of, contract_counts, tables, steps, error FROM sync_log "
                          "ORDER BY started_at DESC LIMIT ?", [limit])
        cols = [d[0] for d in cur.description]
        rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    finally:
        con.close()
    for r in rows:
        for k in ("contract_counts", "tables", "steps"):
            r[k] = json.loads(r[k]) if r[k] else None
    return rows


def _rows(source: DataSource, names: list[str]) -> dict[str, int]:
    have = {t.name: t.rows for t in source.tables()}
    return {n: have[n] for n in names if n in have}


def run(source: DataSource, apply: bool = False, version: str | None = None, db_path: Path | None = None,
        ops_db: Path | None = None, reload: Callable[[], object] | None = None) -> dict:
    """Sync the contract tables from source into the serving store at db_path; the log row as a dict."""
    db_path = Path(db_path or paths.DB_PATH)
    version = version or contract.selected_version()
    log = Log(source.name, version, "apply" if apply else "dry-run", Path(ops_db or paths.OPS_DB))
    work: Path | None = None
    new = db_path.with_name(db_path.stem + ".next.duckdb")
    try:
        if not intake.is_on():
            return log.finish("refused", intake.message("the sync"))
        if apply and db.backend() != "duckdb" and db_path == paths.DB_PATH:
            raise RuntimeError("the sync swaps DuckDB files; a Postgres serving store (PROCINTEL_DB_URL) is not built yet")
        if isinstance(source, LocalSource) and source.path == db_path:
            raise RuntimeError("the local source is the serving store itself: nothing to sync")

        t = time.time()                                                              # 1 check
        report = contract.check(source, version)
        log.row["as_of"] = (source.as_of() or None)
        if log.row["as_of"] is not None and log.row["as_of"].tzinfo is not None:
            log.row["as_of"] = log.row["as_of"].astimezone(timezone.utc).replace(tzinfo=None)
        log.row["contract_counts"] = report.counts()
        failed = [f"{r.table}.{r.check}: {r.detail}" for r in report.results if r.status == contract.FAIL]
        log.step("check", t, f"{report.counts()['pass']} pass, {len(failed)} fail")
        if failed:
            return log.finish("refused", "contract failed: " + "; ".join(failed[:5]))

        names = sorted(contract.load(version))
        incoming = _rows(source, names)
        current: dict[str, int] = {}
        if db_path.exists():
            cur = LocalSource(db_path)
            try:
                current = _rows(cur, names)
            finally:
                cur.close()
        log.row["tables"] = {n: {"current": current.get(n), "incoming": incoming.get(n)} for n in names}
        if not apply:
            return log.finish("dry-run")

        if Path(str(db_path) + ".wal").exists():
            raise RuntimeError(f"{db_path.name} has unwritten changes (a .wal file): retry when no job is writing")

        t = time.time()                                                              # 2 copy
        work = Path(tempfile.mkdtemp(prefix="procintel-sync-", dir=db_path.parent))
        export(source, work, names)
        if db_path.exists():
            shutil.copy2(db_path, new)
        con = duckdb.connect(str(new))
        try:
            for n in names:
                con.execute(f'CREATE OR REPLACE TABLE "{n}" AS SELECT * FROM read_parquet(?)', [str(work / f"{n}.parquet")])
            con.execute("CHECKPOINT")
        finally:
            con.close()
        log.step("copy", t, f"{len(names)} tables, {sum(incoming.values())} rows")

        t = time.time()                                                              # 3 verify
        check_new = LocalSource(new)
        try:
            after = contract.check(check_new, version)
            got = _rows(check_new, names)
        finally:
            check_new.close()
        bad = [r for r in after.results if r.status == contract.FAIL]
        if bad or got != incoming:
            raise RuntimeError(f"the new copy failed verification ({len(bad)} contract failure(s); "
                               f"rows {'match' if got == incoming else 'differ'})")
        log.step("verify", t, "contract and row counts match")

        t = time.time()                                                              # 4 swap
        if db_path.exists():
            shutil.copy2(db_path, db_path.with_name(db_path.stem + ".before-sync.duckdb"))
        os.replace(new, db_path)
        detail = "swapped"
        from procintel.core import vector_index
        if vector_index.backend() == "qdrant" and db_path == paths.DB_PATH:
            n_vec = sum(vector_index.sync(k) for k in vector_index.SOURCES)
            detail += f"; {n_vec} vectors synced to Qdrant"
        if reload:
            reload()
            detail += "; backend reloaded"
        log.step("swap", t, detail)
        return log.finish("applied")
    except Exception as e:  # noqa: BLE001 - every failure is logged, and the serving store is left as it was
        if new.exists():
            new.unlink()
        return log.finish("failed", f"{type(e).__name__}: {e}")
    finally:
        if work is not None:
            shutil.rmtree(work, ignore_errors=True)


def main(argv: list[str]) -> int:
    from procintel import datasource
    apply = "--apply" in argv
    argv = [a for a in argv if a != "--apply"]
    args = dict(zip(argv[::2], argv[1::2]))
    src = datasource.get(args.get("--source"))
    try:
        r = run(src, apply=apply, version=args.get("--version"))
    finally:
        src.close()
    for s in r["steps"]:
        print(f"  {s['step']:7} {s['seconds']:>7.2f}s  {s['detail']}")
    for n, v in (r["tables"] or {}).items():
        if v["current"] != v["incoming"]:
            print(f"  {n}: {v['current']} -> {v['incoming']} rows")
    print(f"sync {r['id']} from {r['source']} ({r['mode']}): {r['status']}" + (f" - {r['error']}" if r["error"] else ""))
    return 0 if r["status"] in ("applied", "dry-run") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
