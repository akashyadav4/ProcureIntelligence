"""A fresh install starts with intake off (PROCINTEL_INTAKE_DEFAULT=off); switching it on with nothing stored queues the full build."""
from __future__ import annotations

import pytest

from procintel.core import intake, paths
from procintel.jobs import store


@pytest.fixture
def fresh(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "INTAKE_FILE", tmp_path / "intake.json")
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "jobs.duckdb", raising=False)
    monkeypatch.delenv("PROCINTEL_INTAKE_DEFAULT", raising=False)


def test_intake_is_on_by_default_and_off_when_the_environment_says_so(fresh, monkeypatch):
    assert intake.is_on()
    monkeypatch.setenv("PROCINTEL_INTAKE_DEFAULT", "off")
    assert not intake.is_on() and intake.state()["on"] is False
    intake.set_on(True, "admin")                       # a saved choice beats the default
    assert intake.is_on()


def test_nothing_is_queued_while_off_or_after_a_finished_build(fresh, monkeypatch):
    queued = []
    monkeypatch.setattr(store, "enqueue", lambda *a, **k: queued.append((a, k)) or "job1")
    monkeypatch.setattr(intake, "build_done", lambda: False)
    intake.set_on(False, "admin")
    assert intake.first_build("admin") is None
    intake.set_on(True, "admin")
    monkeypatch.setattr(intake, "build_done", lambda: True)
    assert intake.first_build("admin") is None and not queued


def test_switching_on_before_a_build_finished_queues_one_refresh(fresh, monkeypatch):
    queued = []
    monkeypatch.setattr(store, "enqueue", lambda *a, **k: queued.append((a, k)) or "job1")
    monkeypatch.setattr(intake, "build_done", lambda: False)
    monkeypatch.setenv("PROCINTEL_FIRST_BUILD_ICRS", "7")
    intake.set_on(True, "admin")
    assert intake.first_build("admin") == "job1"
    (kind, reason, params), kw = queued[0]
    assert kind == "refresh" and params == {"fetch": True, "n_icrs": 7} and "first build" in reason and kw["priority"] == "high"


def test_an_empty_install_starts_and_answers_503_until_the_first_build(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from procintel.api import state as st
    from procintel.api.app import create_app
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "procintel.duckdb")
    monkeypatch.setattr(paths, "INTAKE_FILE", tmp_path / "intake.json")
    monkeypatch.setattr(st, "DB_PATH", tmp_path / "procintel.duckdb")
    monkeypatch.setattr(st, "_state", None)
    monkeypatch.setenv("PROCINTEL_AUTH", "off")
    monkeypatch.setenv("PROCINTEL_INTAKE_DEFAULT", "off")
    with pytest.raises(st.NoDataYet):
        st.state(tmp_path / "procintel.duckdb")
    with TestClient(create_app(), raise_server_exceptions=False) as c:      # the API starts with no data at all
        assert c.get("/v1/health").status_code == 200
        r = c.get("/v1/options")
        assert r.status_code == 503 and r.json()["intakeOn"] is False and "switch data intake on" in r.json()["error"]
        r = c.get("/v1/projects")                     # a route that opens the database itself: no file yet (DuckDB) is the same answer
        assert r.status_code == 503 and "switch data intake on" in r.json()["error"]


def test_a_database_left_half_built_is_no_data_yet_until_a_build_finishes(tmp_path, monkeypatch):
    import duckdb

    from procintel.api import state as st
    db_file = tmp_path / "procintel.duckdb"
    con = duckdb.connect(str(db_file))
    con.execute("CREATE TABLE documents (doc_id VARCHAR)")
    con.execute("INSERT INTO documents VALUES ('d1')")
    con.close()
    monkeypatch.setattr(paths, "DB_PATH", db_file)
    monkeypatch.setattr(st, "_state", None)
    with pytest.raises(st.NoDataYet, match="has not finished"):          # documents, but no country table: the build stopped midway
        st.state(db_file)
    con = duckdb.connect(str(db_file))
    con.execute("CREATE TABLE refresh_log (status VARCHAR)")
    con.execute("INSERT INTO refresh_log VALUES ('ok')")
    con.close()
    with pytest.raises(duckdb.Error):                                       # a build that finished and cannot be read is a real fault
        st.state(db_file)
