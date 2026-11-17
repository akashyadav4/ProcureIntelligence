"""The intake switch (procintel.core.intake): off stops every way data comes in, and on resumes where it stopped."""
import asyncio
from datetime import timedelta

import pytest

from procintel.core import intake
from procintel.jobs import handlers, store, worker


class Clock:
    t = 1e6

    def __call__(self):
        return self.t


@pytest.fixture
def off():
    intake.set_on(False, "tester", "maintenance")
    yield
    intake.set_on(True, "tester")


def test_on_by_default_and_the_state_is_saved(off):
    s = intake.state()
    assert s["on"] is False and s["by"] == "tester" and s["reason"] == "maintenance" and s["at"]
    with pytest.raises(intake.IntakePaused, match="switched off by tester.*maintenance"):
        intake.require_on("the refresh")
    intake.set_on(True, "tester")
    assert intake.is_on() and intake.state()["reason"] is None


def test_the_worker_neither_queues_nor_starts_source_jobs_while_off(tmp_path, monkeypatch, off):
    db = tmp_path / "jobs.duckdb"
    monkeypatch.setattr(worker, "SCHEDULE", {"refresh": timedelta(days=7), "detect_changes": timedelta(hours=1),
                                             "retention": timedelta(days=1)})
    ran = []
    for kind in ("refresh", "detect_changes", "sync", "retention"):
        monkeypatch.setitem(handlers.REGISTRY, kind, lambda p, c, ctx, k=kind: (ran.append(k), (yield {"s": 1}))[1])
    store.enqueue("sync", "queued before the switch", db_path=db)
    w = worker.Worker(worker.Activity(Clock()), {}, db)
    for _ in range(5):
        w.tick()
    assert set(ran) == {"retention"}                                              # work that reads no source goes on
    held = {j["kind"]: j["status"] for j in store.recent(db_path=db) if j["kind"] in intake.INTAKE_JOBS}
    assert held == {"sync": "pending"}                                            # nothing scheduled, the sync held
    intake.set_on(True, "tester")
    for _ in range(5):
        w.tick()
    assert {"detect_changes", "refresh", "sync"} <= set(ran)                      # back on: everything resumes


def test_a_running_source_job_stops_at_its_next_step(tmp_path, monkeypatch):
    db = tmp_path / "jobs.duckdb"
    steps = []

    def two_steps(p, cursor, ctx):
        if not cursor:
            steps.append(1)
            intake.set_on(False, "tester")                                           # switched off during step 1
            yield {"step": 1}
        steps.append(2)
        yield {"step": 2}
    monkeypatch.setitem(handlers.REGISTRY, "detect_changes", two_steps)
    store.enqueue("detect_changes", "t", db_path=db)
    assert worker.run_one(store.next_pending(db), worker.Activity(Clock()), {}, db) == "pending"
    assert steps == [1]
    intake.set_on(True, "tester")
    assert worker.run_one(store.next_pending(db), worker.Activity(Clock()), {}, db) == "done"
    assert steps == [1, 2]                                                           # resumed from its cursor


def test_the_refresh_and_the_readers_refuse_to_start(off):
    from procintel.ingestion import refresh
    from procintel.pipeline import detect
    with pytest.raises(intake.IntakePaused):
        refresh.run(fetch=False)
    with pytest.raises(intake.IntakePaused):
        next(detect.detect_steps({}, None, {}))


def test_a_sync_is_refused_and_logged(tmp_path, off):
    from pathlib import Path
    from procintel.datasource import sync
    from procintel.datasource.parquet import ParquetSource
    s = ParquetSource(Path(__file__).resolve().parents[1] / "fixtures" / "reference")
    r = sync.run(s, apply=True, db_path=tmp_path / "store.duckdb", ops_db=tmp_path / "ops.duckdb")
    s.close()
    assert r["status"] == "refused" and "intake is switched off" in r["error"]
    assert not (tmp_path / "store.duckdb").exists()


def test_mcp_subscriptions_close_and_wait_while_off(monkeypatch):
    from procintel.pipeline import mcp_listen
    opened = []

    async def session(server, st, on_change):
        opened.append(server["name"])
        st.update(state="listening")
        await asyncio.sleep(3600)
    monkeypatch.setattr(mcp_listen, "_session", session)
    monkeypatch.setattr(mcp_listen, "INTAKE_POLL", 0.01)

    async def scenario():
        stop = asyncio.Event()
        task = asyncio.create_task(mcp_listen.follow({"name": "s1"}, stop=stop))
        await asyncio.sleep(0.05)
        assert mcp_listen._state["s1"]["state"] == "listening" and opened == ["s1"]
        intake.set_on(False, "tester")
        await asyncio.sleep(0.1)
        assert mcp_listen._state["s1"]["state"] == "paused" and opened == ["s1"]    # closed, not reopened
        intake.set_on(True, "tester")
        await asyncio.sleep(0.1)
        assert opened == ["s1", "s1"]                                                # reopened once back on
        stop.set()
        await task
    asyncio.run(scenario())


def test_a_change_heard_while_off_is_not_read(off, tmp_path):
    from procintel.pipeline import mcp_listen
    assert mcp_listen.queue_read("s1", jobs_db=tmp_path / "jobs.duckdb") is None
