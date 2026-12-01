"""Running a debug run: its stages execute in order in a background thread, and the run can be paused, resumed,
stepped one stage at a time, or reset.

How pausing works: every stage calls `ctx.checkpoint()` at safe points (between pages, tables, figures, passages), and
the engine calls it between stages. A paused run waits at the next checkpoint, so everything finished so far is saved
and can be inspected; Play continues from there. Step runs one stage and pauses again. Reset stops the thread and
forgets every stage's results, keeping the source document.

A stage is a plain function that takes a StageContext and returns a StageResult (the settings it used, a short
summary, and its outputs). Stages live in procintel.debugrun.stages, one module each, listed there in order.
"""
from __future__ import annotations

import logging
import threading
import traceback
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from procintel.debugrun import store

log = logging.getLogger(__name__)


# --- what a stage is ---------------------------------------------------------------------------------------------

@dataclass
class StageResult:
    params: dict[str, Any]                 # the settings actually used (model names, limits, which chunker, ...)
    summary: dict[str, Any]                # a few numbers and notes for the canvas and the top of the panel
    items: list[dict[str, Any]] = field(default_factory=list)   # the outputs, one per page / table / passage ...


@dataclass(frozen=True)
class Stage:
    id: str                                # stable key, e.g. "chunking"
    name: str                              # shown on the canvas
    part: str                              # "document" (Play after loading) or "question" (Play after asking)
    does: str                              # one sentence: what the stage does
    run: Callable[["StageContext"], StageResult]


class Stopped(Exception):
    """Raised inside a stage at a checkpoint after Reset, to unwind the worker thread."""


class StageContext:
    """What a stage can see and do: the run's description, its folder, earlier stages' outputs, and the engine."""

    def __init__(self, run_id: str, stage: Stage, worker: "Worker"):
        self.run_id = run_id
        self.stage = stage
        self._worker = worker
        self.meta: dict[str, Any] = store.get_meta(run_id)

    def path(self, name: str) -> Path:
        """A file in the run's folder (source.pdf, bank.txt, pages/3.png, ...)."""
        return store.run_dir(self.run_id) / name

    def checkpoint(self) -> None:
        """A safe point to pause at. Call between units of work (pages, figures, passages)."""
        self._worker.checkpoint()

    def progress(self, done: int, total: int, note: str = "") -> None:
        store.set_stage(self.run_id, self.stage.id, progress={"done": done, "total": total, "note": note})

    def output(self, stage_id: str) -> list[dict]:
        """Every output of an earlier stage."""
        return store.all_items(self.run_id, stage_id)

    def remember(self, **values: Any) -> None:
        """Keep values later stages need (the document type, the text to chunk, ...) in the run's description."""
        store.set_meta(self.run_id, values)
        self.meta.update(values)


# --- the worker thread -------------------------------------------------------------------------------------------

def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Worker:
    """Runs one run's stages of one part in a thread. One worker per run at a time."""

    def __init__(self, run_id: str, stages: list[Stage]):
        self.run_id = run_id
        self.stages = stages
        self._go = threading.Event()       # set: run; clear: wait at the next checkpoint
        self._stop = False                 # Reset asked: unwind at the next checkpoint
        self._step = False                 # pause again after the current stage
        self._thread: threading.Thread | None = None

    # controls (called from API requests)

    def start(self, step: bool = False) -> None:
        self._step = step
        self._go.set()
        if not self.alive():
            self._thread = threading.Thread(target=self._loop, name=f"debugrun-{self.run_id}", daemon=True)
            self._thread.start()

    def pause(self) -> None:
        self._go.clear()

    def stop(self, timeout: float = 30) -> None:
        self._stop = True
        self._go.set()
        if self._thread:
            self._thread.join(timeout)

    def alive(self) -> bool:
        return bool(self._thread and self._thread.is_alive())

    # inside the thread

    def checkpoint(self) -> None:
        if self._stop:
            raise Stopped()
        if not self._go.is_set():
            store.set_meta(self.run_id, {"status": "paused"})
            self._go.wait()
            if self._stop:
                raise Stopped()
            store.set_meta(self.run_id, {"status": "running"})

    def _loop(self) -> None:
        store.set_meta(self.run_id, {"status": "running", "error": None})
        try:
            for stage in self.stages:
                if store.stages(self.run_id).get(stage.id, {}).get("status") == "done":
                    continue                       # finished before a pause or a backend restart
                self.checkpoint()
                self._run_stage(stage)
                if self._step:
                    self._go.clear()               # Step: one stage, then wait
                    self._step = False
            store.set_meta(self.run_id, {"status": "done"})
        except Stopped:
            store.set_meta(self.run_id, {"status": "stopped"})
        except Exception as e:                     # a stage failed: keep the error where the panel shows it
            store.set_meta(self.run_id, {"status": "failed", "error": f"{type(e).__name__}: {e}"})

    def _run_stage(self, stage: Stage) -> None:
        store.set_stage(self.run_id, stage.id, status="running", started=_now(), ended=None, error=None, progress=None)
        try:
            result = stage.run(StageContext(self.run_id, stage, self))
            store.put_items(self.run_id, stage.id, result.items)   # inside the try: a failure to save is a failure
        except Stopped:
            store.set_stage(self.run_id, stage.id, status="stopped", ended=_now())
            raise
        except Exception as e:
            log.warning("debug run %s: stage %s failed", self.run_id, stage.id, exc_info=True)
            store.set_stage(self.run_id, stage.id, status="failed", ended=_now(),
                            error=f"{type(e).__name__}: {e}\n{traceback.format_exc(limit=4)}")
            raise
        store.set_stage(self.run_id, stage.id, status="done", ended=_now(), params=result.params,
                        summary=result.summary, progress=None)


# --- the controls the API calls ----------------------------------------------------------------------------------

_workers: dict[str, Worker] = {}
_workers_lock = threading.Lock()


def _stages_of(part: str) -> list[Stage]:
    from procintel.debugrun.stages import STAGES   # imported here: the stage modules import this one
    return [s for s in STAGES if s.part == part]


def play(run_id: str, part: str = "document") -> None:
    """Start the part's stages, or resume a paused run."""
    _control(run_id, part, step=False)


def step(run_id: str, part: str = "document") -> None:
    """Run the next stage only, then pause."""
    _control(run_id, part, step=True)


def _control(run_id: str, part: str, step: bool) -> None:
    with _workers_lock:
        w = _workers.get(run_id)
        if w is None or not w.alive():   # a new worker for this part (the last one finished, or ran the other part)
            w = _workers[run_id] = Worker(run_id, _stages_of(part))
        w.start(step=step)


def pause(run_id: str) -> None:
    with _workers_lock:
        w = _workers.get(run_id)
    if w and w.alive():
        w.pause()


def reset(run_id: str) -> None:
    """Stop the run and forget every stage's results and its question; the source document stays."""
    with _workers_lock:
        w = _workers.pop(run_id, None)
    if w:
        w.stop()
    store.clear_stages(run_id)
    store.set_meta(run_id, {"status": "ready", "error": None, "question": None})


def delete(run_id: str) -> None:
    reset(run_id)
    store.delete(run_id)


def status(run_id: str) -> str:
    """The run's status. A run saved as running or paused with no live worker was cut off by a backend restart."""
    s = store.get_meta(run_id).get("status", "ready")
    with _workers_lock:
        w = _workers.get(run_id)
    if s in ("running", "paused") and not (w and w.alive()):
        return "interrupted"
    return s
