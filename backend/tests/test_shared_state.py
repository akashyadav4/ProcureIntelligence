"""Edits saved on the Settings page reach every replica (procintel.core.shared_state). A "replica" here is the same process whose in-memory state is
made stale on purpose: the file is written the way another process would write it, then the process notices."""
from __future__ import annotations

import json
import os

import pytest

from procintel.api import config, model_keys
from procintel.core import paths, shared_state


@pytest.fixture
def shared(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "DATA_DIR", tmp_path)
    monkeypatch.setattr(paths, "CONFIG_FILE", tmp_path / "config.json")
    monkeypatch.setattr(config, "SAVED", tmp_path / "config.json")
    monkeypatch.setenv("PROCINTEL_KEYS_DIR", str(tmp_path))
    for v in ("PROCINTEL_LLM_API_KEY", "PROCINTEL_JUDGE_API_KEY", "PROCINTEL_BATCH_API_KEY"):
        monkeypatch.delenv(v, raising=False)
    monkeypatch.setattr(model_keys, "_from_env", {})
    shared_state.clear()
    shared_state.register_defaults()
    yield tmp_path
    shared_state.clear()
    config.reload_saved()                     # leave the process settings as they were


def other_replica_saves(tmp, **settings):
    """What another process does: writes config.json."""
    (tmp / "config.json").write_text(json.dumps(settings))
    os.utime(tmp / "config.json", ns=(10**18 + len(settings), 10**18 + len(json.dumps(settings))))   # a distinct signature, whatever the clock


def test_a_setting_saved_by_another_replica_is_applied_here_and_a_removed_one_goes_back(shared):
    before = config.listing()
    default = next(s["value"] for s in before if s["key"] == "llm_temperature")
    other_replica_saves(shared, llm_temperature=0.55)
    assert shared_state.refresh(force=True) == ["config"]
    assert next(s["value"] for s in config.listing() if s["key"] == "llm_temperature") == 0.55
    (shared / "config.json").unlink()                                  # the other replica reset it to the default
    assert shared_state.refresh(force=True) == ["config"]
    assert next(s["value"] for s in config.listing() if s["key"] == "llm_temperature") == default


def test_a_model_key_saved_elsewhere_is_applied_and_a_removed_page_key_restores_the_environment(shared, monkeypatch):
    monkeypatch.setenv("PROCINTEL_LLM_API_KEY", "key-from-the-environment")
    model_keys.load()
    shared_state.register_defaults()                                    # watch with the environment's key as the starting point
    (shared / "model_keys.json").write_text(json.dumps({"llm": "key-saved-on-the-page"}))
    assert "model_keys" in shared_state.refresh(force=True)
    assert os.environ["PROCINTEL_LLM_API_KEY"] == "key-saved-on-the-page"
    (shared / "model_keys.json").write_text(json.dumps({}))
    os.utime(shared / "model_keys.json", ns=(2 * 10**18, 2 * 10**18))
    assert "model_keys" in shared_state.refresh(force=True)
    assert os.environ["PROCINTEL_LLM_API_KEY"] == "key-from-the-environment"      # the .env key is back


def test_an_unchanged_file_costs_nothing_and_checks_are_throttled(shared, monkeypatch):
    calls = []
    real = shared_state.signature
    monkeypatch.setattr(shared_state, "signature", lambda p: calls.append(p) or real(p))
    assert shared_state.refresh(force=True) == []
    first = len(calls)
    assert shared_state.refresh() == [] and len(calls) == first                    # inside the interval: no stat call at all
    monkeypatch.setattr(shared_state, "CHECK_SECONDS", 0)
    assert shared_state.refresh() == [] and len(calls) > first


def test_this_replicas_own_save_is_not_applied_again(shared):
    applied = []
    shared_state.watch("own", lambda: shared / "own.json", lambda: applied.append(1))
    (shared / "own.json").write_text("{}")
    shared_state.applied("own")                                                    # the process wrote it itself
    assert shared_state.refresh(force=True) == [] and applied == []
    (shared / "own.json").write_text('{"x": 1}')                                   # now someone else changes it
    assert shared_state.refresh(force=True) == ["own"] and applied == [1]


def test_a_file_that_cannot_be_applied_is_logged_and_never_breaks_a_request(shared, caplog):
    def boom():
        raise ValueError("bad file")
    shared_state.watch("bad", lambda: shared / "bad.json", boom)
    (shared / "bad.json").write_text("{not json")
    assert shared_state.refresh(force=True) == []                                  # nothing raised
    assert "could not apply bad" in caplog.text
    assert shared_state.refresh(force=True) == []                                  # not retried on every request, only at the next change


def test_saving_through_the_api_functions_marks_the_write_as_applied_here(shared):
    config.update({"llm_temperature": 0.4}, save=True)
    assert (shared / "config.json").exists() and shared_state.refresh(force=True) == []
    model_keys.put("llm", "a-valid-key-1234")
    assert shared_state.refresh(force=True) == []
