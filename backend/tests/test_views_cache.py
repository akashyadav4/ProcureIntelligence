"""The short-lived cache of the monitoring and package views (procintel.monitoring.cache)."""
from __future__ import annotations

import pytest

from procintel.core import paths
from procintel.monitoring import cache


def test_the_answer_is_computed_once_and_returned_as_a_copy():
    calls = []
    def compute():
        calls.append(1)
        return {"rows": [1, 2]}
    a = cache.memo("t", "k", compute)
    a["rows"].append(99)                                                  # a caller changing its answer must not change the cache
    b = cache.memo("t", "k", compute)
    assert b == {"rows": [1, 2]} and len(calls) == 1 and (cache.hits, cache.misses) == (1, 1)
    assert cache.memo("t", "other", compute) == {"rows": [1, 2]} and len(calls) == 2                      # another key is another answer


def test_nothing_is_kept_for_a_missing_result_or_when_switched_off(monkeypatch):
    calls = []
    assert cache.memo("t", "x", lambda: calls.append(1)) is None and cache.memo("t", "x", lambda: calls.append(1)) is None
    assert len(calls) == 2                                                # an unknown id is looked up again, never cached
    monkeypatch.setenv("PROCINTEL_VIEWS_CACHE_SECONDS", "0")
    cache.memo("t", "y", lambda: calls.append(1) or 1)
    cache.memo("t", "y", lambda: calls.append(1) or 1)
    assert len(calls) == 4


def test_the_answer_expires_after_its_time_to_live(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(cache.time, "monotonic", lambda: now[0])
    calls = []
    cache.memo("t", "k", lambda: calls.append(1) or "v")
    now[0] += 59
    cache.memo("t", "k", lambda: calls.append(1) or "v")
    assert len(calls) == 1
    now[0] += 2
    cache.memo("t", "k", lambda: calls.append(1) or "v")
    assert len(calls) == 2


def test_a_new_data_version_the_status_rules_or_another_database_drop_the_kept_answer(tmp_path, monkeypatch):
    from procintel.jobs import store as jobs_store
    calls = []
    compute = lambda: calls.append(1) or "v"                               # noqa: E731
    cache.memo("t", "k", compute)
    monkeypatch.setattr(jobs_store, "data_version", lambda: "2026-11-23T10:00")           # a refresh finished
    cache.memo("t", "k", compute)
    assert len(calls) == 2
    cache.memo("t", "k", compute)
    assert len(calls) == 2                                                  # the new version is kept in turn
    rules = tmp_path / "status_rules.json"
    monkeypatch.setattr(paths, "STATUS_RULES", rules)
    cache.memo("t", "k", compute)
    assert len(calls) == 2                                                  # no rules file before and none now: the same answer
    rules.write_text('{"stale_max_days": 365}')                            # an admin edits the status rules
    cache.memo("t", "k", compute)
    assert len(calls) == 3
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "other.duckdb")
    cache.memo("t", "k", compute)
    assert len(calls) == 4


def test_the_cache_is_bounded(monkeypatch):
    monkeypatch.setattr(cache, "MAX_ENTRIES", 3)
    for i in range(10):
        cache.memo("t", i, lambda i=i: i)
    assert len(cache._store) == 3


def test_the_views_use_the_cache(monkeypatch):
    from procintel.monitoring import views
    calls = []
    monkeypatch.setattr(views, "_projects", lambda only: calls.append(only) or [{"projectId": "P1"}])
    assert views.projects() == [{"projectId": "P1"}] and views.projects() == [{"projectId": "P1"}]
    assert len(calls) == 1
    views.projects(["P2", "P1"])
    views.projects(["P1", "P2"])                                            # the same set in another order is the same answer
    assert len(calls) == 2
