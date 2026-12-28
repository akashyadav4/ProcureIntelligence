"""The local data source: the backend's own main database, read-only, opened through procintel.core.db.

Used by the sync to check the copy it just built. Its tables carry no version columns, so it reads whole tables.
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path

import duckdb

from procintel.core import db, paths
from procintel.datasource.base import ChangesNotSupported, DataSourceError, TableInfo


class LocalSource:
    name = "local"

    def __init__(self, db_path: Path | str | None = None):
        self.path = Path(db_path) if db_path is not None else paths.DB_PATH
        self._con = db.connect(self.path, read_only=True)

    def _names(self) -> list[str]:
        """Base tables of the connection's current database and schema."""
        rows = self._con.execute("SELECT table_name FROM duckdb_tables() WHERE database_name = current_database() "
                                 "AND schema_name = current_schema() ORDER BY 1").fetchall()
        return [r[0] for r in rows]

    def tables(self) -> list[TableInfo]:
        out = []
        for t in self._names():
            cols = self._con.execute("SELECT column_name, data_type FROM duckdb_columns() WHERE database_name = "
                                     "current_database() AND schema_name = current_schema() AND table_name = ? "
                                     "ORDER BY column_index", [t]).fetchall()
            n = self._con.execute(f'SELECT count(*) FROM "{_ident(t)}"').fetchall()[0][0]
            out.append(TableInfo(name=t, columns=dict(cols), rows=n))
        return out

    def as_of(self) -> datetime | None:
        return None

    def read(self, table: str, since: str | None = None) -> duckdb.DuckDBPyRelation:
        if since is not None:
            raise ChangesNotSupported("the local source has no version columns yet: read whole tables (since=None)")
        if table not in self._names():
            raise DataSourceError(f"the local source has no table {table!r}")
        return self._con.sql(f'SELECT * FROM "{_ident(table)}"')

    def supports_changes(self) -> bool:
        return False

    def close(self) -> None:
        self._con.close()


def _ident(name: str) -> str:
    return name.replace('"', '""')
