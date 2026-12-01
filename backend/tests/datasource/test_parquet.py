"""The Parquet data source, the export that writes it, and the reference dataset (tests/fixtures/reference/)."""
from datetime import datetime
from pathlib import Path

import duckdb
import pytest

from procintel import datasource
from procintel.datasource import ChangesNotSupported, DataSourceError, contract
from procintel.datasource.local import LocalSource
from procintel.datasource.parquet import ParquetSource, export

REFERENCE = Path(__file__).resolve().parents[1] / "fixtures" / "reference"


@pytest.fixture
def scratch_db(tmp_path):
    p = tmp_path / "scratch.duckdb"
    con = duckdb.connect(str(p))
    con.execute("CREATE TABLE project (project_id VARCHAR, approved TIMESTAMPTZ, vec FLOAT[])")
    con.execute("INSERT INTO project VALUES ('P1', '2020-01-02 03:04:05+00', [0.5, 1.5]), ('P2', NULL, NULL)")
    con.execute("CREATE TABLE refresh_log (finished_at TIMESTAMP, status VARCHAR)")
    con.execute("INSERT INTO refresh_log VALUES ('2026-11-01 10:00', 'ok')")
    con.close()
    return p


def test_export_then_read_gives_the_same_tables(scratch_db, tmp_path):
    local = LocalSource(scratch_db)
    counts = export(local, tmp_path / "out", ["project"])
    expected = {t.name: t for t in local.tables()}["project"]
    local.close()
    assert counts == {"project": 2}
    pq = ParquetSource(tmp_path / "out")
    got = {t.name: t for t in pq.tables()}["project"]
    assert (got.columns, got.rows) == (expected.columns, expected.rows)
    assert pq.as_of() == datetime(2026, 11, 1, 10, 0)
    assert sorted(pq.read("project").project("project_id").fetchall()) == [("P1",), ("P2",)]
    pq.close()


def test_selected_by_setting(monkeypatch, tmp_path):
    monkeypatch.setenv("PROCINTEL_DATA_SOURCE", "parquet")
    monkeypatch.setenv("PROCINTEL_PARQUET_DIR", str(REFERENCE))
    s = datasource.get()
    assert s.name == "parquet" and s.folder == REFERENCE
    s.close()


def test_missing_setting_or_folder_fails_loudly(monkeypatch, tmp_path):
    monkeypatch.delenv("PROCINTEL_PARQUET_DIR", raising=False)
    with pytest.raises(DataSourceError, match="PROCINTEL_PARQUET_DIR"):
        ParquetSource()
    with pytest.raises(DataSourceError, match="does not exist"):
        ParquetSource(tmp_path / "nowhere")


def test_unknown_table_and_changes_are_refused():
    s = ParquetSource(REFERENCE)
    with pytest.raises(DataSourceError, match="'nope'"):
        s.read("nope")
    with pytest.raises(ChangesNotSupported):
        s.read("project", since="v1")
    s.close()


def test_reference_dataset_passes_the_serving_contract():
    s = ParquetSource(REFERENCE)
    report = contract.check(s, "v0")
    s.close()
    assert report.ok, [r for r in report.results if r.status == "fail"]
    assert report.counts()["pass"] == 120   # 24 tables x 5 checks (present, columns, key, rows, standard)
