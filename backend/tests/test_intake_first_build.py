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


def test_nothing_is_queued_while_off_or_when_data_exists(fresh, monkeypatch):
    queued = []
    monkeypatch.setattr(store, "enqueue", lambda *a, **k: queued.append((a, k)) or "job1")
    monkeypatch.setattr(intake, "has_data", lambda: False)
    intake.set_on(False, "admin")
    assert intake.first_build("admin") is None
    intake.set_on(True, "admin")
    monkeypatch.setattr(intake, "has_data", lambda: True)
    assert intake.first_build("admin") is None and not queued


def test_switching_on_with_nothing_stored_queues_one_refresh(fresh, monkeypatch):
    queued = []
    monkeypatch.setattr(store, "enqueue", lambda *a, **k: queued.append((a, k)) or "job1")
    monkeypatch.setattr(intake, "has_data", lambda: False)
    monkeypatch.setenv("PROCINTEL_FIRST_BUILD_ICRS", "7")
    intake.set_on(True, "admin")
    assert intake.first_build("admin") == "job1"
    (kind, reason, params), kw = queued[0]
    assert kind == "refresh" and params == {"fetch": True, "n_icrs": 7} and "first build" in reason and kw["priority"] == "high"
