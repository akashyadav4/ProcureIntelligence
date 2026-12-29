"""The sync: copy the gold tables from a data source into the backend's serving store.

    1 check    the source against the serving contract; any failure stops here
    2 copy     the contract tables into a new DuckDB file
    3 verify   the new file against the contract, and its row counts against what the source gave
    4 index    what the map searches and counts, worked out once from the copied tables
    5 swap     the new file in (atomic rename; the previous one is kept as <db>.before-sync.duckdb)
    6 log      every run in sync_log

A failure at any step leaves the serving store untouched. A dry run (the default) stops after step 1.

    python -m procintel.datasource.sync --source databricks            # dry run
    python -m procintel.datasource.sync --source databricks --apply
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

from procintel import datasource
from procintel.core import db, paths
from procintel.datasource import contract
from procintel.datasource.base import DataSource
from procintel.datasource.local import LocalSource
from procintel.datasource.parquet import export
from procintel.geospatial import index

LOG_DDL = """CREATE TABLE IF NOT EXISTS sync_log (id VARCHAR PRIMARY KEY, finished_at TIMESTAMP, source VARCHAR,
    mode VARCHAR, status VARCHAR, tables JSON, error VARCHAR)"""


def _log(result: dict, ops_db: Path) -> dict:
    ops_db.parent.mkdir(parents=True, exist_ok=True)
    con = db.connect(ops_db)
    try:
        con.execute(LOG_DDL)
        con.execute("INSERT INTO sync_log VALUES (?, ?, ?, ?, ?, ?, ?)",
                    [result["id"], datetime.now(timezone.utc).replace(tzinfo=None), result["source"], result["mode"],
                     result["status"], json.dumps(result["tables"]), result["error"]])
    finally:
        con.close()
    return result


def run(source: DataSource, apply: bool = False, db_path: Path | None = None, ops_db: Path | None = None) -> dict:
    db_path, ops_db = Path(db_path or paths.DB_PATH), Path(ops_db or paths.OPS_DB)
    result = {"id": uuid.uuid4().hex[:12], "source": source.name, "mode": "apply" if apply else "dry-run",
              "status": "failed", "tables": {}, "error": None}
    work: Path | None = None
    try:
        report = contract.check(source)
        failed = [f"{r.table}.{r.check}: {r.detail}" for r in report.results if r.status == contract.FAIL]
        if failed:
            result.update(status="refused", error="contract failed: " + "; ".join(failed[:5]))
            return _log(result, ops_db)
        names = sorted(contract.load())
        rows = {t.name: t.rows for t in source.tables()}
        result["tables"] = {n: rows[n] for n in names}
        if not apply:
            result["status"] = "dry-run"
            return _log(result, ops_db)

        db_path.parent.mkdir(parents=True, exist_ok=True)
        work = Path(tempfile.mkdtemp(prefix="sync-", dir=db_path.parent))
        export(source, work, names)
        new = work / "new.duckdb"
        con = db.connect(new)
        try:
            for n in names:
                con.execute(f'CREATE TABLE "{n}" AS SELECT * FROM read_parquet(?)', [str(work / f"{n}.parquet")])
        finally:
            con.close()
        check_new = LocalSource(new)
        try:
            after = contract.check(check_new)
            got = {t.name: t.rows for t in check_new.tables()}
        finally:
            check_new.close()
        if not after.ok or got != result["tables"]:
            raise RuntimeError("the new copy failed verification")
        index.build(new, work)
        if db_path.exists():
            shutil.copy2(db_path, db_path.with_name(db_path.stem + ".before-sync.duckdb"))
        os.replace(new, db_path)
        result["status"] = "applied"
    except Exception as e:  # noqa: BLE001 - logged; the serving store is left as it was
        result["error"] = f"{type(e).__name__}: {e}"
    finally:
        if work is not None:
            shutil.rmtree(work, ignore_errors=True)
    return _log(result, ops_db)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="copy the gold tables into the backend")
    parser.add_argument("--source", help="databricks or parquet (default: PROCINTEL_DATA_SOURCE)")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)
    source = datasource.get(args.source)
    try:
        r = run(source, apply=args.apply)
    finally:
        source.close()
    for name, n in r["tables"].items():
        print(f"  {n:8d}  {name}")
    print(f"sync from {r['source']} ({r['mode']}): {r['status']}" + (f" - {r['error']}" if r["error"] else ""))
    return 0 if r["status"] in ("applied", "dry-run") else 1


if __name__ == "__main__":
    sys.exit(main())
