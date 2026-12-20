"""What the running job is doing, saved on its row so that the admin app can show it.

The worker binds a job before it runs it and releases it after (bind, unbind). While one is bound, step() names the step that is
running and keeps how long each step took, and note() leaves a short remark, such as a request that is being retried. Outside a job
(the command line) every call does nothing, so any module may call them. A failure to save never reaches the job.
"""
from __future__ import annotations

import contextlib
import logging
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from procintel.jobs import store

log = logging.getLogger(__name__)
_bound = threading.local()   # the job of this thread: its id, the jobs database and what has been saved so far


def _iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def bind(job_id: str, db_path: Path | None = None) -> None:
    _bound.state = {"id": job_id, "db_path": db_path, "data": {"steps": [], "current": None, "note": None}}


def unbind() -> None:
    _bound.state = None


def _save(state: dict) -> None:
    try:
        store.set_progress(state["id"], state["data"], state["db_path"])
    except Exception:  # noqa: BLE001 - what the job is doing is for people to read; it must never stop the job
        log.debug("progress not saved", exc_info=True)


@contextlib.contextmanager
def step(name: str):
    """Names the step that runs inside the block, and records its seconds when it ends. An error leaves the step as the current one:
    the job failed in it."""
    state = getattr(_bound, "state", None)
    if not state:
        yield
        return
    start = time.time()
    state["data"].update(current={"name": name, "since": _iso()}, note=None)
    _save(state)
    yield   # an error leaves the step as current: the job failed in it
    state["data"]["steps"].append({"name": name, "seconds": round(time.time() - start, 1)})
    state["data"]["current"] = None
    _save(state)


def note(text: str | None) -> None:
    """A short remark on the running step (None clears it). Saved only when it changes."""
    state = getattr(_bound, "state", None)
    if not state or state["data"].get("note") == text:
        return
    state["data"]["note"] = text
    _save(state)
