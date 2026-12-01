"""The Parquet data source: a folder with one <table>.parquet file per table, plus an optional _manifest.json.

The folder is what export() writes from any other source, so it doubles as a snapshot (a reference dataset for tests,
a hand-over file set, a copy of gold for a machine without a warehouse). PROCINTEL_PARQUET_DIR names the folder.

_manifest.json: {"source": "local", "as_of": "<ISO time>", "exported_at": "<ISO time>", "tables": {"<t>": rows}}.
Without it as_of() is None. Its tables carry no version columns yet, so it reads whole tables only.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

import duckdb

from procintel.datasource.base import ChangesNotSupported, DataSource, DataSourceError, TableInfo

MANIFEST = "_manifest.json"


class ParquetSource:
    name = "parquet"

    def __init__(self, folder: Path | str | None = None):
        folder = folder or os.environ.get("PROCINTEL_PARQUET_DIR", "").strip()
        if not folder:
            raise DataSourceError("the parquet source needs a folder: set PROCINTEL_PARQUET_DIR")
        self.folder = Path(folder).expanduser()
        if not self.folder.is_dir():
            raise DataSourceError(f"the parquet folder {self.folder} does not exist")
        self._con = duckdb.connect()

    def _file(self, table: str) -> Path:
        return self.folder / f"{table}.parquet"

    def _names(self) -> list[str]:
        return sorted(p.stem for p in self.folder.glob("*.parquet"))

    def tables(self) -> list[TableInfo]:
        out = []
        for t in self._names():
            f = str(self._file(t))
            cols = self._con.execute("SELECT column_name, column_type FROM (DESCRIBE SELECT * FROM read_parquet(?))",
                                     [f]).fetchall()
            n = self._con.execute("SELECT count(*) FROM read_parquet(?)", [f]).fetchall()[0][0]
            out.append(TableInfo(name=t, columns=dict(cols), rows=n))
        return out

    def manifest(self) -> dict:
        p = self.folder / MANIFEST
        return json.loads(p.read_text()) if p.exists() else {}

    def as_of(self) -> datetime | None:
        v = self.manifest().get("as_of")
        return datetime.fromisoformat(v) if v else None

    def read(self, table: str, since: str | None = None) -> duckdb.DuckDBPyRelation:
        if since is not None:
            raise ChangesNotSupported("the parquet source has no version columns yet: read whole tables (since=None)")
        if not self._file(table).exists():
            raise DataSourceError(f"the parquet source has no table {table!r} in {self.folder}")
        return self._con.read_parquet(str(self._file(table)))

    def supports_changes(self) -> bool:
        return False

    def close(self) -> None:
        self._con.close()


def export(source: DataSource, folder: Path | str, tables: list[str] | None = None) -> dict[str, int]:
    """Write tables of any source to <folder>/<table>.parquet with a manifest; rows written per table.
    tables=None writes every table the source lists."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    names = tables if tables is not None else [t.name for t in source.tables()]
    counts: dict[str, int] = {}
    for t in names:
        rel = source.read(t)
        rel.write_parquet(str(folder / f"{t}.parquet"))
        counts[t] = rel.aggregate("count(*)").fetchall()[0][0]
    as_of = source.as_of()
    (folder / MANIFEST).write_text(json.dumps({
        "source": source.name, "as_of": as_of.isoformat() if as_of else None,
        "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "tables": counts}, indent=1) + "\n")
    return counts
