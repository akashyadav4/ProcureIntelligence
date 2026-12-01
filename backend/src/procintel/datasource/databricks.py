"""The Databricks data source: the tables of one Unity Catalog schema, read through a SQL warehouse.

Settings:
  PROCINTEL_DATABRICKS_HOST        workspace URL, https://<workspace>.cloud.databricks.com
  PROCINTEL_DATABRICKS_SCHEMA      catalog.schema holding the tables, e.g. prism_dev.gold
  PROCINTEL_DATABRICKS_WAREHOUSE   SQL warehouse ID (optional: a running warehouse, else the first one)
  PROCINTEL_DATABRICKS_TOKEN       the NAME of the environment variable holding the access token
                                   (default PROCINTEL_DATABRICKS); the value itself never sits in settings

  PROCINTEL_DATABRICKS_RESULTS     inline | external | auto (default auto), see "Result modes"

Queries go through the SQL Statement Execution API. A table read is loaded into an in-memory DuckDB table with each
column cast to its DuckDB type, so the rest of the backend sees the same types as from any other source (Databricks
types are translated by duckdb_type()).

Result modes
  inline    disposition=INLINE, format=JSON_ARRAY: rows come in the response, chunk after chunk.
  external  disposition=EXTERNAL_LINKS, format=JSON_ARRAY: the response lists presigned cloud-storage links; each chunk
            is downloaded and loaded ONE AT A TIME (only one chunk's rows are in memory), following
            next_chunk_internal_link (else next_chunk_index, via GET /api/2.0/sql/statements/{id}/result/chunks/{n})
            until neither is present. An expired link (past its `expiration`, or refused on download) is replaced by
            re-requesting that chunk, up to _LINK_RETRIES times.
  auto      inline first (today's behaviour); if Databricks refuses the result for size (the documented 25 MiB inline
            ceiling aborts the statement), the statement is re-run in external mode. Why not a probe: a count(*) or
            size estimate costs a second query on every read and still misses wide rows, while the inline attempt is
            free for the common small table and a big table pays one aborted attempt.
  JSON_ARRAY is used in external mode too: it is the only format that yields the same all-text values as the inline
  path, so the same CAST-from-VARCHAR loading and duckdb_type() casting apply unchanged. ARROW_STREAM/CSV (also
  documented, external only) would need a different loader and gain nothing here.

Verified from the official docs (read 2026-11-23)
  https://docs.databricks.com/api/workspace/statementexecution/executestatement
    - INLINE returns JSON_ARRAY; a result over 25 MiB aborts execution and no result is available.
    - EXTERNAL_LINKS: up to 100 GiB, links expire within 15 minutes, the download request must not carry an
      Authorization header; JSON_ARRAY is supported with both dispositions, ARROW_STREAM and CSV only external.
    - result.external_links[]: external_link, expiration, chunk_index, row_offset, row_count, byte_count,
      next_chunk_index (absent on the last chunk), next_chunk_internal_link (opaque absolute path, joined with the host).
    - data_array rows are arrays of strings, nulls are JSON null; manifest carries total_row_count/total_chunk_count and
      `truncated`.
  https://docs.databricks.com/aws/en/dev-tools/sql-execution-tutorial
    - GET /api/2.0/sql/statements/{id}/result/chunks/{n} returns a new presigned URL for that chunk.
    - "you must not set an Authorization header in the download requests".
NOT verified (assumptions, no live workspace was available; no test ran against Databricks)
  - The body of a downloaded JSON_ARRAY file is assumed to be one JSON array of row arrays (also accepted: an object
    with a "data_array" key).
  - The exact error text when inline exceeds 25 MiB: size refusal is recognised by keywords (see _SIZE_WORDS).
  - That an expired link is refused with 400/401/403 on download: any of those triggers a re-request; the `expiration`
    field is also checked before each download.
  - Whether one external_links array can hold several entries: all entries are consumed in order if so.
"""
from __future__ import annotations

import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Iterator

import duckdb
import httpx

from procintel.datasource.base import ChangesNotSupported, DataSourceError, TableInfo

TIMEOUT = 120
_LINK_RETRIES = 2          # times one chunk's presigned link is re-requested after it expired
_EXPIRY_MARGIN = timedelta(seconds=30)
_SIZE_WORDS = ("25 mib", "mib", "too large", "exceed", "size limit", "result size", "larger than")
_MODES = ("inline", "external", "auto")


class _SizeRefused(DataSourceError):
    """Inline mode was refused because the result is too big (auto mode falls back to external links)."""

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
                 warehouse: str | None = None, transport: httpx.BaseTransport | None = None,
                 results: str | None = None):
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
        self.results = (results or env("PROCINTEL_DATABRICKS_RESULTS", "") or "auto").strip().lower()
        if self.results not in _MODES:
            raise DataSourceError(f"PROCINTEL_DATABRICKS_RESULTS must be one of {', '.join(_MODES)} (got {self.results!r})")
        # presigned downloads go through their own client: it must NOT carry the Databricks Authorization header
        self._dl = httpx.Client(timeout=TIMEOUT, transport=transport)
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

    def _submit(self, statement: str, params: dict[str, str] | None, disposition: str) -> dict:
        body = {"warehouse_id": self.warehouse(), "statement": statement, "wait_timeout": "50s",
                "on_wait_timeout": "CONTINUE", "disposition": disposition, "format": "JSON_ARRAY",
                "parameters": [{"name": k, "value": v} for k, v in (params or {}).items()]}
        r = self._http.post(self.host + "/api/2.0/sql/statements", json=body)
        try:
            self._raise(r)
        except DataSourceError as e:
            if disposition == "INLINE" and r.status_code in (400, 413) and any(w in str(e).lower() for w in _SIZE_WORDS):
                raise _SizeRefused(str(e)) from None
            raise
        j = r.json()
        deadline = time.time() + TIMEOUT
        while j.get("status", {}).get("state") in ("PENDING", "RUNNING") and time.time() < deadline:
            time.sleep(2)
            j = self._get(f"/api/2.0/sql/statements/{j['statement_id']}")
        state = j.get("status", {}).get("state")
        if state != "SUCCEEDED":
            msg = j.get("status", {}).get("error", {}).get("message", "")
            if disposition == "INLINE" and state in ("FAILED", "CANCELED", "CLOSED") and any(w in msg.lower() for w in _SIZE_WORDS):
                raise _SizeRefused(f"Databricks query {state}: {msg[:300]}")
            raise DataSourceError(f"Databricks query {state}: {msg[:300]}")
        if (j.get("manifest") or {}).get("truncated"):
            raise DataSourceError("Databricks truncated the result (row or byte limit); refusing a partial table")
        return j

    def query_batches(self, statement: str, params: dict[str, str] | None = None) -> tuple[list[str], Iterator[list[list]]]:
        """Run one statement; column names and an iterator of row batches (one result chunk at a time)."""
        if self.results == "external":
            j = self._submit(statement, params, "EXTERNAL_LINKS")
            external = True
        else:
            try:
                j = self._submit(statement, params, "INLINE")
                external = False
            except _SizeRefused:
                if self.results == "inline":
                    raise
                j = self._submit(statement, params, "EXTERNAL_LINKS")
                external = True
        cols = [c["name"] for c in j["manifest"]["schema"]["columns"]]
        gen = self._external_batches(j) if external else self._inline_batches(j)
        return cols, gen

    def _inline_batches(self, j: dict) -> Iterator[list[list]]:
        result = j.get("result") or {}
        yield list(result.get("data_array") or [])
        link = result.get("next_chunk_internal_link")
        while link:
            part = self._get(link)
            yield list(part.get("data_array") or [])
            link = part.get("next_chunk_internal_link")

    def _external_batches(self, j: dict) -> Iterator[list[list]]:
        sid = j["statement_id"]
        result = j.get("result") or {}
        while True:
            links = result.get("external_links") or []
            if not links:
                return                                   # empty result: no links
            for entry in links:
                idx = entry.get("chunk_index", 0)
                yield self._download(sid, idx, entry)
            last = links[-1]
            nxt = last.get("next_chunk_internal_link")
            if not nxt and last.get("next_chunk_index") is not None:
                nxt = f"/api/2.0/sql/statements/{sid}/result/chunks/{last['next_chunk_index']}"
            if not nxt:
                return
            result = self._get(nxt)

    def _fresh_entry(self, sid: str, idx: int) -> dict:
        links = self._get(f"/api/2.0/sql/statements/{sid}/result/chunks/{idx}").get("external_links") or []
        entry = next((e for e in links if e.get("chunk_index", idx) == idx), None)
        if not entry or not entry.get("external_link"):
            raise DataSourceError(f"Databricks returned no download link for result chunk {idx}")
        return entry

    @staticmethod
    def _expired(entry: dict) -> bool:
        exp = entry.get("expiration")
        if not exp:
            return False
        try:
            when = datetime.fromisoformat(str(exp).replace("Z", "+00:00"))
        except ValueError:
            return False
        if when.tzinfo is None:
            when = when.replace(tzinfo=timezone.utc)
        return when - _EXPIRY_MARGIN <= datetime.now(timezone.utc)

    def _download(self, sid: str, idx: int, entry: dict) -> list[list]:
        """One chunk's rows from its presigned link; an expired link is re-requested (never log the URL: it is a credential)."""
        for attempt in range(_LINK_RETRIES + 1):
            if self._expired(entry) and attempt < _LINK_RETRIES:
                entry = self._fresh_entry(sid, idx)
                continue
            try:
                r = self._dl.get(entry["external_link"])        # no Authorization header on purpose
            except httpx.HTTPError as e:
                raise DataSourceError(f"downloading result chunk {idx} failed: {type(e).__name__}") from None
            if r.status_code in (400, 401, 403) and attempt < _LINK_RETRIES:
                entry = self._fresh_entry(sid, idx)
                continue
            if r.status_code >= 400:
                raise DataSourceError(f"downloading result chunk {idx} failed: HTTP {r.status_code}")
            try:
                data = r.json()
            except ValueError:
                raise DataSourceError(f"result chunk {idx} is not valid JSON") from None
            if isinstance(data, dict):
                data = data.get("data_array") or []
            if not isinstance(data, list):
                raise DataSourceError(f"result chunk {idx} has an unexpected shape")
            return data
        raise DataSourceError(f"result chunk {idx}: the download link kept expiring")

    def query(self, statement: str, params: dict[str, str] | None = None) -> tuple[list[str], list[list]]:
        """Run one statement; column names and rows (values as Databricks returns them in JSON: text or null)."""
        cols, batches = self.query_batches(statement, params)
        rows: list[list] = []
        for b in batches:
            rows += b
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
            names, batches = self.query_batches(f"SELECT * FROM {self._fq(table)}")
            raw = f'"raw__{table}"'
            self._con.execute(f"CREATE TABLE {raw} ({', '.join(f'c{i} VARCHAR' for i in range(len(names)))})")
            try:
                for rows in batches:                   # one chunk in memory at a time
                    if rows:
                        self._con.executemany(f"INSERT INTO {raw} VALUES ({', '.join('?' * len(names))})", rows)
            except Exception:
                self._con.execute(f"DROP TABLE IF EXISTS {raw}")   # a failed chunk leaves no half-loaded table
                raise
            casts = ", ".join(f'CAST(c{i} AS {cols.get(n, "VARCHAR")}) AS "{n}"' for i, n in enumerate(names))
            self._con.execute(f'CREATE TABLE "{table}" AS SELECT {casts} FROM {raw}; DROP TABLE {raw}')
            self._loaded.add(table)
        return self._con.table(table)

    def supports_changes(self) -> bool:
        return False

    def close(self) -> None:
        self._http.close()
        self._dl.close()
        self._con.close()
