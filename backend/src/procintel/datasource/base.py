"""The interface every data source implements: where the backend's tables come from.

A data source lists its tables, reads one (all rows, or the rows changed since a version once tables carry version
columns) and says when its data was last refreshed. The sync (planned: docs/data/swappable-components.md) copies what
a source returns into the serving store the API reads; the API itself never talks to a source.

Rows come back as a DuckDB relation, so every source (local files, Parquet, a Databricks warehouse) hands over the
same thing and the same SQL runs on it.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol, runtime_checkable

import duckdb


class DataSourceError(RuntimeError):
    """A data source cannot do what was asked (unknown source or table, an unsupported read)."""


class ChangesNotSupported(DataSourceError):
    """This source cannot read only the rows changed since a version: its tables carry no version columns yet."""


@dataclass(frozen=True)
class TableInfo:
    name: str
    columns: dict[str, str]          # column name -> type, in table order
    rows: int
    version: str | None = None       # None until the table carries version columns


@runtime_checkable
class DataSource(Protocol):
    name: str

    def tables(self) -> list[TableInfo]:
        """Every table this source provides, sorted by name."""

    def as_of(self) -> datetime | None:
        """When this source's data was last refreshed; None when it cannot tell."""

    def read(self, table: str, since: str | None = None) -> duckdb.DuckDBPyRelation:
        """All rows of a table, or with `since` only the rows changed after that version (ChangesNotSupported when
        the source cannot). The relation is valid until close()."""

    def supports_changes(self) -> bool:
        """True when read(table, since=...) works."""

    def close(self) -> None:
        """Release the connection; relations returned by read() stop working."""
