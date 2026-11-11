"""The standard columns every serving table carries (docs/data/data-model.md), and the step that fills them.

    _source          where the row comes from: a source ID (wb.procnotices, upload, ...) or derived:<module>
    _source_ref      the record's ID in that source, or the row's key for derived rows
    _ingested_at     when this exact content was first stored (kept across rebuilds through table _row_seen)
    _as_of           when the data was last read or rebuilt (the time of the run that filled the columns)
    _public_from     when the record became public, where the source says (else NULL)
    _classification  disclosure class: public, official_use_only, confidential, strictly_confidential (D4 pending:
                     every source today is public World Bank data)
    _row_hash        hash of the row's content columns (every column not starting with "_")

apply() is idempotent and cheap: it adds missing columns and fills them. It runs at the end of the refresh, after the
change-detection pipeline writes rows, and after an upload (tables are rebuilt with CREATE OR REPLACE, which drops the
columns; a run puts them back with the same _ingested_at for unchanged content).

    python -m procintel.datamodel.standard            # fill the standard columns in the main database now
"""
from __future__ import annotations

import contextlib
import sys
from dataclasses import dataclass
from datetime import datetime, timezone

import duckdb

from procintel.core import db

COLUMNS = {"_source": "VARCHAR", "_source_ref": "VARCHAR", "_ingested_at": "TIMESTAMP", "_as_of": "TIMESTAMP",
           "_public_from": "TIMESTAMP", "_classification": "VARCHAR", "_row_hash": "VARCHAR"}
REQUIRED = ["_source", "_source_ref", "_ingested_at", "_as_of", "_classification", "_row_hash"]   # never NULL
CLASSES = ("public", "official_use_only", "confidential", "strictly_confidential")


@dataclass(frozen=True)
class Rule:
    source: str                 # SQL expression for _source
    ref: str                    # SQL expression for _source_ref
    public_from: str = "NULL"   # SQL expression for _public_from
    classification: str = "'public'"


def _key(*cols: str) -> str:
    return " || '/' || ".join(f"CAST({c} AS VARCHAR)" for c in cols)


def _derived(module: str) -> str:
    return f"'derived:{module}'"


DOCUMENT_SOURCE = "CASE WHEN txt_url IS NULL THEN 'upload' ELSE 'wb.documents' END"   # uploads have no txt_url

RULES: dict[str, Rule] = {
    "projects": Rule("'wb.projects'", "project_id", "board_approval"),
    "project": Rule("'wb.projects'", "project_id", "board_approval"),
    "country": Rule(_derived("procintel.ingestion.tables"), "country_code"),
    "project_place": Rule(_derived("procintel.monitoring.places"), _key("project_id", "place")),
    "project_evidence": Rule(_derived("procintel.prediction.evidence"), _key("kind", "project_id", "ref")),
    "notices": Rule("'wb.procnotices'", "notice_id", "notice_date"),
    "notice_m": Rule("'wb.procnotices'", "notice_id", "notice_date"),
    "package": Rule(_derived("procintel.ingestion.tables"), "package_id", "tender_start"),
    "contract_award": Rule("'wb.finances_one.contract_awards'", _key("wb_contract_number", "supplier_id"), "signing_date"),
    "supplier": Rule(_derived("procintel.ingestion.entities"), "firm_id"),
    "award_supplier": Rule(_derived("procintel.ingestion.tables"), _key("package_id", "firm_id")),
    "documents": Rule(DOCUMENT_SOURCE, "doc_id", "doc_date"),
    "document_m": Rule(DOCUMENT_SOURCE, "doc_id", "doc_date"),
    "document_project": Rule(_derived("procintel.ingestion.tables"), _key("doc_id", "project_id")),
    "doc_table": Rule(_derived("procintel.ingestion.doc_tables"), _key("doc_id", "tseq")),
    "chunk": Rule(_derived("procintel.ingestion.chunk"), "chunk_id"),
    "chunk_vec": Rule(_derived("procintel.core.embed"), _key("chunk_id", "model")),
    "chunk_tag": Rule(_derived("procintel.ingestion.tag"), _key("chunk_id", "model", "tag")),
    "chunk_problem": Rule(_derived("procintel.ingestion.problem_tag"), _key("chunk_id", "model")),
    "package_vec": Rule(_derived("procintel.core.embed"), _key("package_id", "model")),
    "rating_check": Rule(_derived("procintel.prediction.ratings"), "doc_id"),
    "procurement_check": Rule(_derived("procintel.prediction.procurement_rating"), "doc_id"),
    "cpia": Rule("'wb.indicators.cpia'", _key("country_code", "year", "indicator")),
    "wgi": Rule("'wb.indicators.wgi'", _key("country_code", "year", "indicator")),
}

SEEN_DDL = """CREATE TABLE IF NOT EXISTS _row_seen (tbl VARCHAR, ref VARCHAR, row_hash VARCHAR, first_seen TIMESTAMP,
    PRIMARY KEY (tbl, ref, row_hash))"""


def utc_naive(t: datetime | None) -> datetime:
    """A time as naive UTC (the TIMESTAMP columns hold UTC); a naive input is taken as UTC already."""
    t = t or datetime.now(timezone.utc)
    return t.replace(tzinfo=None) if t.tzinfo is None else t.astimezone(timezone.utc).replace(tzinfo=None)


@contextlib.contextmanager
def utc_session(con: duckdb.DuckDBPyConnection):
    """Run in UTC: zoned times then convert to UTC, and a row hash (which includes times as text) is the same on every
    machine whatever its local zone. The connection's own zone is restored afterwards."""
    before = con.execute("SELECT current_setting('TimeZone')").fetchall()[0][0]
    con.execute("SET TimeZone = 'UTC'")
    try:
        yield
    finally:
        con.execute(f"SET TimeZone = '{before}'")


def _q(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def content_columns(con: duckdb.DuckDBPyConnection, table: str) -> list[str]:
    cols = con.execute("SELECT column_name FROM duckdb_columns() WHERE database_name = current_database() AND "
                       "schema_name = current_schema() AND table_name = ? ORDER BY column_index", [table]).fetchall()
    return [c for (c,) in cols if not c.startswith("_")]


def row_hash_sql(columns: list[str]) -> str:
    return "md5(CAST(to_json(struct_pack(" + ", ".join(f"{_q(c)} := {_q(c)}" for c in columns) + ")) AS VARCHAR))"


def _exists(con: duckdb.DuckDBPyConnection, table: str) -> bool:
    return bool(con.execute("SELECT 1 FROM duckdb_tables() WHERE database_name = current_database() AND "
                            "schema_name = current_schema() AND table_name = ?", [table]).fetchall())


def apply(con: duckdb.DuckDBPyConnection, tables: list[str] | None = None, now: datetime | None = None) -> dict[str, int]:
    """Add and fill the standard columns on the given tables (default: every table with a rule); rows per table."""
    now = utc_naive(now)
    con.execute(SEEN_DDL)
    out: dict[str, int] = {}
    with utc_session(con):
        for t in tables or list(RULES):
            out.update(_apply_one(con, t, now))
    return out


def _apply_one(con: duckdb.DuckDBPyConnection, t: str, now: datetime) -> dict[str, int]:
    rule = RULES.get(t)
    if rule is None or not _exists(con, t):
        return {}
    cols = content_columns(con, t)
    for c, ty in COLUMNS.items():
        con.execute(f"ALTER TABLE {_q(t)} ADD COLUMN IF NOT EXISTS {c} {ty}")
    con.execute(f"""UPDATE {_q(t)} SET _source = {rule.source}, _source_ref = {rule.ref},
                    _public_from = CAST({rule.public_from} AS TIMESTAMP), _classification = {rule.classification},
                    _row_hash = {row_hash_sql(cols)}, _as_of = ?""", [now])
    con.execute(f"""INSERT INTO _row_seen SELECT DISTINCT ?, _source_ref, _row_hash, ? FROM {_q(t)}
                    ON CONFLICT DO NOTHING""", [t, now])
    con.execute(f"""UPDATE {_q(t)} SET _ingested_at = s.first_seen FROM _row_seen s
                    WHERE s.tbl = ? AND s.ref = {_q(t)}._source_ref AND s.row_hash = {_q(t)}._row_hash""", [t])
    return {t: con.execute(f"SELECT count(*) FROM {_q(t)}").fetchall()[0][0]}


def apply_db(tables: list[str] | None = None, db_path=None) -> dict[str, int]:
    con = db.connect(db_path) if db_path is not None else db.connect()
    try:
        return apply(con, tables)
    finally:
        con.close()


if __name__ == "__main__":
    for t, n in apply_db(sys.argv[1:] or None).items():
        print(f"{t}: {n}")
