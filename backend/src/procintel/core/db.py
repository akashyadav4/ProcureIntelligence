"""Every DuckDB connection goes through here."""
from __future__ import annotations

from pathlib import Path

import duckdb

from procintel.core import paths

CLASH = "different configuration"   # DuckDB: one process opens a file either read-only or read-write at a time


def connect(path: Path | str | None = None, read_only: bool = False) -> duckdb.DuckDBPyConnection:
    p = str(path if path is not None else paths.DB_PATH)
    try:
        return duckdb.connect(p, read_only=read_only)
    except duckdb.ConnectionException as e:
        if not read_only or CLASH not in str(e):
            raise
        return duckdb.connect(p)    # this process is writing the file: read through a read-write connection
