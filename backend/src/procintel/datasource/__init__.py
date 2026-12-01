"""Where the backend's data comes from: one setting picks the source (docs/data/swappable-components.md).

PROCINTEL_DATA_SOURCE selects it:
  local (default)   the backend's own main database (procintel.datasource.local)
  parquet           a folder of <table>.parquet files, PROCINTEL_PARQUET_DIR (procintel.datasource.parquet)
  databricks        one Unity Catalog schema through a SQL warehouse, PROCINTEL_DATABRICKS_* (procintel.datasource.databricks)

Adding a source is one module implementing procintel.datasource.base.DataSource plus one line in SOURCES.
"""
from __future__ import annotations

import os
from typing import Callable

from procintel.datasource.base import ChangesNotSupported, DataSource, DataSourceError, TableInfo
from procintel.datasource.databricks import DatabricksSource
from procintel.datasource.local import LocalSource
from procintel.datasource.parquet import ParquetSource

SOURCES: dict[str, Callable[..., DataSource]] = {"local": LocalSource, "parquet": ParquetSource,
                                               "databricks": DatabricksSource}

__all__ = ["ChangesNotSupported", "DataSource", "DataSourceError", "SOURCES", "TableInfo", "get", "selected"]


def selected() -> str:
    return os.environ.get("PROCINTEL_DATA_SOURCE", "").strip().lower() or "local"


def get(name: str | None = None, **options) -> DataSource:
    """Open the named source (default: the one PROCINTEL_DATA_SOURCE selects). An unknown name fails loudly rather
    than falling back to local, so a mistyped setting can never read the wrong data unnoticed."""
    key = (name or selected()).strip().lower()
    if key not in SOURCES:
        raise DataSourceError(f"unknown data source {key!r} (PROCINTEL_DATA_SOURCE); known: {', '.join(sorted(SOURCES))}")
    return SOURCES[key](**options)
