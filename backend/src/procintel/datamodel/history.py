"""Every version of notices and documents, kept (docs/data/layers-and-catalog.md, "Versions and the point-in-time view").

notices and documents hold the current version of each record; the refresh replaces them. Beside each, a history
table (notices_history, documents_history) keeps every version that has been seen, with

    _row_hash     hash of the content columns (procintel.datamodel.standard.row_hash_sql)
    _valid_from   when this version was first seen
    _valid_to     when it stopped being current (NULL while current)
    _is_current   true for the version the current table holds
    _removed      true for a removal marker: the record left the source

record() compares the current table with the history: a new or changed record closes its current version and opens a new
one; with complete=True (a full refresh) a record that is gone is closed and gets a removal marker. History starts with
the first run: versions replaced before it were never stored.

    python -m procintel.datamodel.history            # record the current versions in the main database now
"""
from __future__ import annotations

import sys
from datetime import datetime, timezone

import duckdb

from procintel.core import db
from procintel.datamodel.standard import _exists, _q, content_columns, row_hash_sql, utc_naive, utc_session

TRACKED = {"notices": "notice_id", "documents": "doc_id"}


def _ensure(con: duckdb.DuckDBPyConnection, table: str, cols: list[str]) -> str:
    h = f"{table}_history"
    types = dict(con.execute("SELECT column_name, data_type FROM duckdb_columns() WHERE database_name = "
                             "current_database() AND schema_name = current_schema() AND table_name = ?", [table]).fetchall())
    if not _exists(con, h):
        defs = ", ".join(f"{_q(c)} {types[c]}" for c in cols)
        con.execute(f"CREATE TABLE {_q(h)} ({defs}, _row_hash VARCHAR, _valid_from TIMESTAMP, _valid_to TIMESTAMP, "
                    "_is_current BOOLEAN, _removed BOOLEAN)")
    else:   # a column the source added later joins the history too
        have = {c for (c,) in con.execute("SELECT column_name FROM duckdb_columns() WHERE table_name = ?", [h]).fetchall()}
        for c in cols:
            if c not in have:
                con.execute(f"ALTER TABLE {_q(h)} ADD COLUMN {_q(c)} {types[c]}")
    return h


def record(con: duckdb.DuckDBPyConnection, complete: bool = True, now: datetime | None = None) -> dict[str, dict]:
    """Record new versions of the tracked tables; per table: opened (new or changed) and removed."""
    now = utc_naive(now)
    with utc_session(con):
        return _record(con, complete, now)


def _record(con: duckdb.DuckDBPyConnection, complete: bool, now: datetime) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for table, key in TRACKED.items():
        if not _exists(con, table):
            continue
        cols = content_columns(con, table)
        h = _ensure(con, table, cols)
        k = _q(key)
        con.execute(f"CREATE OR REPLACE TEMP TABLE _cur AS SELECT DISTINCT ON ({k}) *, {row_hash_sql(cols)} AS _h "
                    f"FROM (SELECT {', '.join(_q(c) for c in cols)} FROM {_q(table)}) ORDER BY {k}")
        changed = f"""SELECT c.{k} FROM _cur c LEFT JOIN {_q(h)} v ON v.{k} = c.{k} AND v._is_current AND NOT v._removed
                      WHERE v._row_hash IS DISTINCT FROM c._h"""
        n_open = con.execute(f"SELECT count(*) FROM ({changed})").fetchall()[0][0]
        con.execute(f"UPDATE {_q(h)} SET _valid_to = ?, _is_current = false WHERE _is_current AND {k} IN ({changed})", [now])
        con.execute(f"""INSERT INTO {_q(h)} ({', '.join(_q(c) for c in cols)}, _row_hash, _valid_from, _valid_to,
                        _is_current, _removed)
                        SELECT {', '.join('c.' + _q(c) for c in cols)}, c._h, ?, NULL, true, false FROM _cur c
                        WHERE c.{k} NOT IN (SELECT {k} FROM {_q(h)} WHERE _is_current)""", [now])
        n_removed = 0
        if complete:
            gone = f"SELECT {k} FROM {_q(h)} WHERE _is_current AND NOT _removed AND {k} NOT IN (SELECT {k} FROM _cur)"
            n_removed = con.execute(f"SELECT count(*) FROM ({gone})").fetchall()[0][0]
            if n_removed:
                con.execute(f"CREATE OR REPLACE TEMP TABLE _gone AS {gone}")
                con.execute(f"UPDATE {_q(h)} SET _valid_to = ?, _is_current = false WHERE _is_current AND {k} IN "
                            "(SELECT * FROM _gone)", [now])
                con.execute(f"INSERT INTO {_q(h)} ({k}, _valid_from, _is_current, _removed) "
                            "SELECT *, ?, true, true FROM _gone", [now])
        out[table] = {"opened": n_open, "removed": n_removed}
    con.execute("DROP TABLE IF EXISTS _cur")
    return out


def as_of(con: duckdb.DuckDBPyConnection, table: str, when: datetime) -> duckdb.DuckDBPyRelation:
    """The versions of a tracked table that were current at `when` (removed records left out): the point-in-time view."""
    if table not in TRACKED:
        raise ValueError(f"{table!r} keeps no history; tracked: {', '.join(TRACKED)}")
    w = utc_naive(when)
    return con.sql(f"SELECT * FROM {_q(table + '_history')} WHERE _valid_from <= TIMESTAMP '{w.isoformat(sep=' ')}' "
                   f"AND (_valid_to IS NULL OR _valid_to > TIMESTAMP '{w.isoformat(sep=' ')}') AND NOT _removed")


def record_db(complete: bool = True, db_path=None) -> dict[str, dict]:
    con = db.connect(db_path) if db_path is not None else db.connect()
    try:
        return record(con, complete)
    finally:
        con.close()


if __name__ == "__main__":
    print(record_db(complete="--partial" not in sys.argv[1:]))
