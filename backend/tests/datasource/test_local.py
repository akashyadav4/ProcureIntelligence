"""Contract tests for the local data source (docs/data/swappable-components.md), on a small scratch database."""
from datetime import datetime

import duckdb
import pytest

from procintel import datasource
from procintel.datasource import ChangesNotSupported, DataSource, DataSourceError
from procintel.datasource.local import LocalSource


@pytest.fixture
def scratch_db(tmp_path):
    p = tmp_path / "scratch.duckdb"
    con = duckdb.connect(str(p))
    con.execute("CREATE TABLE project (project_id VARCHAR, country VARCHAR)")
    con.execute("INSERT INTO project VALUES ('P1', 'KE'), ('P2', 'NP')")
    con.execute("CREATE TABLE package (package_id VARCHAR, project_id VARCHAR, amount DOUBLE)")
    con.execute("INSERT INTO package VALUES ('P1/A', 'P1', 10.5)")
    con.close()
    return p


@pytest.fixture
def source(scratch_db):
    s = LocalSource(scratch_db)
    yield s
    s.close()


def test_default_source_is_local(monkeypatch, scratch_db):
    monkeypatch.delenv("PROCINTEL_DATA_SOURCE", raising=False)
    assert datasource.selected() == "local"
    s = datasource.get(db_path=scratch_db)
    assert isinstance(s, LocalSource) and isinstance(s, DataSource)
    s.close()


def test_unknown_source_fails_loudly(monkeypatch):
    monkeypatch.setenv("PROCINTEL_DATA_SOURCE", "databrick")
    with pytest.raises(DataSourceError, match="'databrick'"):
        datasource.get()


def test_tables_list_columns_types_and_rows(source):
    info = {t.name: t for t in source.tables()}
    assert sorted(info) == ["package", "project"]
    assert info["project"].columns == {"project_id": "VARCHAR", "country": "VARCHAR"}
    assert info["package"].columns["amount"] == "DOUBLE"
    assert (info["project"].rows, info["package"].rows) == (2, 1)
    assert info["project"].version is None


def test_read_returns_every_row(source):
    assert sorted(source.read("project").fetchall()) == [("P1", "KE"), ("P2", "NP")]


def test_read_unknown_table_names_it(source):
    with pytest.raises(DataSourceError, match="'notice'"):
        source.read("notice")


def test_changes_since_a_version_is_refused_not_faked(source):
    assert source.supports_changes() is False
    with pytest.raises(ChangesNotSupported):
        source.read("project", since="v1")


def test_as_of_comes_from_the_last_successful_refresh(scratch_db):
    con = duckdb.connect(str(scratch_db))
    con.execute("CREATE TABLE refresh_log (finished_at TIMESTAMP, status VARCHAR)")
    con.execute("INSERT INTO refresh_log VALUES ('2026-11-01 10:00', 'ok'), ('2026-11-02 10:00', 'failed')")
    con.close()
    s = LocalSource(scratch_db)
    assert s.as_of() == datetime(2026, 11, 1, 10, 0)
    s.close()


def test_as_of_is_none_without_a_refresh_log(source):
    assert source.as_of() is None
