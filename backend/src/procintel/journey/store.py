"""The journey database (data/journey.duckdb, its own file: one writer per DuckDB file). Tables are created on connect."""
from __future__ import annotations

from pathlib import Path

import duckdb

from procintel.core import db, paths

TABLES: list[str] = []   # CREATE TABLE IF NOT EXISTS statements, added by the modules that own a table (register)


def register(statement: str) -> None:
    if statement not in TABLES:
        TABLES.append(statement)


def connect(db_path: Path | None = None) -> duckdb.DuckDBPyConnection:
    path = db_path or paths.JOURNEY_DB
    path.parent.mkdir(parents=True, exist_ok=True)
    con = db.connect(path)
    for statement in TABLES:
        con.execute(statement)
    return con
