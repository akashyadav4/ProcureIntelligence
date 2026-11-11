"""The Databricks data source: the tables of one Unity Catalog schema, read through a SQL warehouse.

Settings:
  PROCINTEL_DATABRICKS_HOST        workspace URL, https://<workspace>.cloud.databricks.com
  PROCINTEL_DATABRICKS_SCHEMA      catalog.schema holding the tables, e.g. prism_dev.gold
  PROCINTEL_DATABRICKS_WAREHOUSE   SQL warehouse ID (optional: a running warehouse, else the first one)
  PROCINTEL_DATABRICKS_TOKEN       the NAME of the environment variable holding the access token
                                   (default PROCINTEL_DATABRICKS); the value itself never sits in settings

Queries go through the SQL Statement Execution API (results inline as JSON, followed chunk by chunk). A table read is
loaded into an in-memory DuckDB table with each column cast to its DuckDB type, so the rest of the backend sees the
same types as from any other source (Databricks types are translated by duckdb_type()). Inline results suit tables of
up to some hundreds of MB; larger gold tables will need the API's external-links mode (not built).
"""
from __future__ import annotations

import os
import re
import time
from datetime import datetime

import duckdb
import httpx

from procintel.datasource.base import ChangesNotSupported, DataSourceError, TableInfo

TIMEOUT = 120

_SIMPLE = {"string": "VARCHAR", "varchar": "VARCHAR", "char": "VARCHAR", "int": "INTEGER", "integer": "INTEGER",
           "bigint": "BIGINT", "long": "BIGINT", "smallint": "SMALLINT", "short": "SMALLINT", "tinyint": "TINYINT",
           "byte": "TINYINT", "double": "DOUBLE", "float": "FLOAT", "real": "FLOAT", "boolean": "BOOLEAN",
           "date": "DATE", "timestamp": "TIMESTAMP WITH TIME ZONE", "timestamp_ntz": "TIMESTAMP", "binary": "BLOB",
           "void": "VARCHAR"}


def duckdb_type(databricks_type: str) -> str:
    """Translate a Databricks (Spark SQL) type name into the DuckDB type name the serving contract uses."""
    t = databricks_type.strip().lower()
    m = re.fullmatch(r"(varchar|char)\(\d+\)", t)
    if m:
        return "VARCHAR"
    m = re.fullmatch(r"decimal\((\d+),\s*(\d+)\)", t)
    if m:
        return f"DECIMAL({m.group(1)},{m.group(2)})"
    m = re.fullmatch(r"array<(.+)>", t)
    if m:
        inner = duckdb_type(m.group(1))
        return "JSON" if inner == "JSON" else f"{inner}[]"
    if t.startswith(("struct", "map", "variant")):
        return "JSON"
    return _SIMPLE.get(t, "VARCHAR")


def _bq(name: str) -> str:
    return "`" + name.replace("`", "``") + "`"


class DatabricksSource:
    name = "databricks"

    def __init__(self, host: str | None = None, schema: str | None = None, token: str | None = None,
                 warehouse: str | None = None, transport: httpx.BaseTransport | None = None):
        env = os.environ.get
        self.host = (host or env("PROCINTEL_DATABRICKS_HOST", "")).strip().rstrip("/")
        full = (schema or env("PROCINTEL_DATABRICKS_SCHEMA", "")).strip()
        self.catalog, _, self.schema = full.partition(".")
        if not self.host or not self.catalog or not self.schema:
            raise DataSourceError("the databricks source needs PROCINTEL_DATABRICKS_HOST and "
                                  "PROCINTEL_DATABRICKS_SCHEMA (catalog.schema)")
        token_var = env("PROCINTEL_DATABRICKS_TOKEN", "").strip() or "PROCINTEL_DATABRICKS"
        token = token or env(token_var, "")
        if not token:
            raise DataSourceError(f"the databricks source needs an access token in the environment variable {token_var}")
        self._warehouse = (warehouse or env("PROCINTEL_DATABRICKS_WAREHOUSE", "")).strip() or None
        self._http = httpx.Client(timeout=TIMEOUT, transport=transport, headers={"Authorization": f"Bearer {token}"})
        self._con = duckdb.connect()
        self._loaded: set[str] = set()
        self._columns: dict[str, dict[str, str]] | None = None

    # --- the warehouse -------------------------------------------------------------------------------------------
    def _get(self, path: str) -> dict:
        r = self._http.get(self.host + path)
        self._raise(r)
        return r.json()

    @staticmethod
    def _raise(r: httpx.Response) -> None:
        if r.status_code >= 400:
            try:
                msg = r.json().get("message", "")
            except ValueError:
                msg = r.text[:200]
            raise DataSourceError(f"Databricks answered {r.status_code}: {msg}")

    def warehouse(self) -> str:
        if not self._warehouse:
            whs = self._get("/api/2.0/sql/warehouses").get("warehouses", [])
            if not whs:
                raise DataSourceError("the Databricks workspace has no SQL warehouse")
            self._warehouse = next((w["id"] for w in whs if w.get("state") == "RUNNING"), whs[0]["id"])
        return self._warehouse

    def query(self, statement: str, params: dict[str, str] | None = None) -> tuple[list[str], list[list]]:
        """Run one statement; column names and rows (values as Databricks returns them in JSON: text or null)."""
        body = {"warehouse_id": self.warehouse(), "statement": statement, "wait_timeout": "50s",
                "on_wait_timeout": "CONTINUE", "disposition": "INLINE", "format": "JSON_ARRAY",
                "parameters": [{"name": k, "value": v} for k, v in (params or {}).items()]}
        r = self._http.post(self.host + "/api/2.0/sql/statements", json=body)
        self._raise(r)
        j = r.json()
        deadline = time.time() + TIMEOUT
        while j.get("status", {}).get("state") in ("PENDING", "RUNNING") and time.time() < deadline:
            time.sleep(2)
            j = self._get(f"/api/2.0/sql/statements/{j['statement_id']}")
        state = j.get("status", {}).get("state")
        if state != "SUCCEEDED":
            raise DataSourceError(f"Databricks query {state}: {j.get('status', {}).get('error', {}).get('message', '')[:300]}")
        cols = [c["name"] for c in j["manifest"]["schema"]["columns"]]
        result = j.get("result") or {}
        rows = list(result.get("data_array") or [])
        link = result.get("next_chunk_internal_link")
        while link:
            part = self._get(link)
            rows += part.get("data_array") or []
            link = part.get("next_chunk_internal_link")
        return cols, rows

    # --- the DataSource interface --------------------------------------------------------------------------------
    def _schema_columns(self) -> dict[str, dict[str, str]]:
        if self._columns is None:
            _, rows = self.query(f"SELECT table_name, column_name, full_data_type FROM {_bq(self.catalog)}."
                                 "information_schema.columns WHERE table_schema = :schema "
                                 "ORDER BY table_name, ordinal_position", {"schema": self.schema})
            out: dict[str, dict[str, str]] = {}
            for t, c, ty in rows:
                out.setdefault(t, {})[c] = duckdb_type(ty)
            self._columns = out
        return self._columns

    def _fq(self, table: str) -> str:
        return f"{_bq(self.catalog)}.{_bq(self.schema)}.{_bq(table)}"

    def tables(self) -> list[TableInfo]:
        cols = self._schema_columns()
        if not cols:
            return []
        union = " UNION ALL ".join(f"SELECT '{t.replace(chr(39), chr(39) * 2)}' AS t, count(*) AS n FROM {self._fq(t)}"
                                   for t in sorted(cols))
        _, rows = self.query(union)
        counts = {t: int(n) for t, n in rows}
        return [TableInfo(name=t, columns=cols[t], rows=counts.get(t, 0)) for t in sorted(cols)]

    def as_of(self) -> datetime | None:
        _, rows = self.query(f"SELECT max(last_altered) FROM {_bq(self.catalog)}.information_schema.tables "
                             "WHERE table_schema = :schema", {"schema": self.schema})
        v = rows[0][0] if rows else None
        return datetime.fromisoformat(v.replace("Z", "+00:00")) if v else None

    def read(self, table: str, since: str | None = None) -> duckdb.DuckDBPyRelation:
        if since is not None:
            raise ChangesNotSupported("the databricks source does not read changes yet (Delta change data feed: "
                                      "planned for incremental sync)")
        cols = self._schema_columns().get(table)
        if cols is None:
            raise DataSourceError(f"the databricks schema {self.catalog}.{self.schema} has no table {table!r}")
        if table not in self._loaded:
            names, rows = self.query(f"SELECT * FROM {self._fq(table)}")
            raw = f'"raw__{table}"'
            self._con.execute(f"CREATE TABLE {raw} ({', '.join(f'c{i} VARCHAR' for i in range(len(names)))})")
            if rows:
                self._con.executemany(f"INSERT INTO {raw} VALUES ({', '.join('?' * len(names))})", rows)
            casts = ", ".join(f'CAST(c{i} AS {cols.get(n, "VARCHAR")}) AS "{n}"' for i, n in enumerate(names))
            self._con.execute(f'CREATE TABLE "{table}" AS SELECT {casts} FROM {raw}; DROP TABLE {raw}')
            self._loaded.add(table)
        return self._con.table(table)

    def supports_changes(self) -> bool:
        return False

    def close(self) -> None:
        self._http.close()
        self._con.close()
