"""Every DuckDB connection goes through here."""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path

import duckdb

from procintel.core import paths

CLASH = "different configuration"   # DuckDB: one process opens a file either read-only or read-write at a time

_current: ContextVar[Path | None] = ContextVar("current_store", default=None)


@contextmanager
def using(path: Path):
    """Read another serving store than the live one: the sync works on the new file before it is swapped in."""
    token = _current.set(path)
    try:
        yield
    finally:
        _current.reset(token)


def connect(path: Path | str | None = None, read_only: bool = False) -> duckdb.DuckDBPyConnection:
    p = str(path if path is not None else _current.get() or paths.DB_PATH)
    try:
        return duckdb.connect(p, read_only=read_only)
    except duckdb.ConnectionException as e:
        if not read_only or CLASH not in str(e):
            raise
        return duckdb.connect(p)    # this process is writing the file: read through a read-write connection
