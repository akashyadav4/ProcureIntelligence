"""Standard columns (procintel.datamodel.standard) and kept versions (procintel.datamodel.history) on scratch tables."""
from datetime import datetime

import duckdb
import pytest

from procintel.datamodel import history, standard

T1, T2, T3 = datetime(2026, 11, 1), datetime(2026, 11, 2), datetime(2026, 11, 3)


@pytest.fixture
def con():
    c = duckdb.connect()
    c.execute("CREATE TABLE notices (notice_id VARCHAR, notice_type VARCHAR, notice_date TIMESTAMPTZ, price_amount DOUBLE)")
    c.execute("INSERT INTO notices VALUES ('N1', 'Invitation for Bids', '2024-01-05 00:00:00+00', 10), "
              "('N2', 'Contract Award', '2024-03-01 00:00:00+00', 20)")
    c.execute("CREATE TABLE documents (doc_id VARCHAR, txt_url VARCHAR, doc_date TIMESTAMPTZ, text VARCHAR)")
    c.execute("INSERT INTO documents VALUES ('D1', 'https://x/d1.txt', '2023-06-01 00:00:00+00', 'report'), "
              "('D2', NULL, NULL, 'uploaded')")
    yield c
    c.close()


def rows(con, sql):
    return con.execute(sql).fetchall()


def test_standard_columns_are_added_and_filled(con):
    standard.apply(con, ["notices", "documents"], now=T1)
    r = rows(con, "SELECT notice_id, _source, _source_ref, _classification, _public_from, _as_of, _ingested_at, "
                  "length(_row_hash) FROM notices ORDER BY 1")
    assert r[0] == ("N1", "wb.procnotices", "N1", "public", datetime(2024, 1, 5), T1, T1, 32)
    assert rows(con, "SELECT doc_id, _source FROM documents ORDER BY 1") == [("D1", "wb.documents"), ("D2", "upload")]


def test_ingested_at_survives_a_rebuild_and_moves_only_when_content_changes(con):
    standard.apply(con, ["notices"], now=T1)
    con.execute("CREATE OR REPLACE TABLE notices AS SELECT notice_id, notice_type, notice_date, price_amount FROM notices")
    con.execute("UPDATE notices SET price_amount = 25 WHERE notice_id = 'N2'")
    standard.apply(con, ["notices"], now=T2)
    assert rows(con, "SELECT notice_id, _ingested_at, _as_of FROM notices ORDER BY 1") == [("N1", T1, T2), ("N2", T2, T2)]


def test_the_row_hash_ignores_the_standard_columns(con):
    standard.apply(con, ["notices"], now=T1)
    h1 = rows(con, "SELECT _row_hash FROM notices ORDER BY notice_id")
    standard.apply(con, ["notices"], now=T2)
    assert rows(con, "SELECT _row_hash FROM notices ORDER BY notice_id") == h1


def test_history_keeps_every_version_and_marks_removals(con):
    assert history.record(con, now=T1)["notices"] == {"opened": 2, "removed": 0}
    assert history.record(con, now=T1)["notices"] == {"opened": 0, "removed": 0}          # nothing changed
    con.execute("UPDATE notices SET price_amount = 11 WHERE notice_id = 'N1'")
    con.execute("DELETE FROM notices WHERE notice_id = 'N2'")
    assert history.record(con, now=T2)["notices"] == {"opened": 1, "removed": 1}
    h = rows(con, "SELECT notice_id, price_amount, _valid_from, _valid_to, _is_current, _removed FROM notices_history "
                  "ORDER BY notice_id, _valid_from, _removed")
    assert h == [("N1", 10.0, T1, T2, False, False), ("N1", 11.0, T2, None, True, False),
                 ("N2", 20.0, T1, T2, False, False), ("N2", None, T2, None, True, True)]
    # the point-in-time view: what was known on each day
    assert sorted(r[:2] for r in history.as_of(con, "notices", T1).project("notice_id, price_amount").fetchall()) == \
        [("N1", 10.0), ("N2", 20.0)]
    assert history.as_of(con, "notices", T3).project("notice_id, price_amount").fetchall() == [("N1", 11.0)]


def test_a_removed_record_that_returns_gets_a_new_version(con):
    history.record(con, now=T1)
    con.execute("DELETE FROM notices WHERE notice_id = 'N2'")
    history.record(con, now=T2)
    con.execute("INSERT INTO notices VALUES ('N2', 'Contract Award', '2024-03-01 00:00:00+00', 20)")
    assert history.record(con, now=T3)["notices"] == {"opened": 1, "removed": 0}
    assert rows(con, "SELECT _removed, _is_current FROM notices_history WHERE notice_id = 'N2' ORDER BY _valid_from, _removed") \
        == [(False, False), (True, False), (False, True)]


def test_a_partial_read_never_removes(con):
    history.record(con, now=T1)
    con.execute("DELETE FROM notices WHERE notice_id = 'N2'")
    assert history.record(con, complete=False, now=T2)["notices"]["removed"] == 0


def test_identical_duplicate_rows_are_one_version(con):
    con.execute("INSERT INTO notices SELECT * FROM notices WHERE notice_id = 'N1'")
    assert history.record(con, now=T1)["notices"]["opened"] == 2
