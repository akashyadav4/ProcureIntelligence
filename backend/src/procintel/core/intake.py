"""The intake switch: one setting that stops all data coming in, from every source, until it is switched back on.

While intake is off:
  - scheduled source reads, "Read now", the weekly refresh and syncs do not run: the job worker neither queues nor
    starts the INTAKE_JOBS kinds, and one already running stops at its next step boundary (back to pending)
  - live MCP subscriptions are closed and not reopened
  - webhooks are refused with 503 and a Retry-After, so the sender delivers again later; nothing is stored
  - uploads (documents, project media) and approving an upload are refused
  - the command-line refresh and sync refuse to start
What keeps working: every answer from the data already stored, the admin pages, and background jobs that read no
source (evaluation, retention, tagging, model training). Switching back on resumes everything where it stopped: each
source keeps its cursor, and held jobs run in their normal order.

The state lives in data/intake.json, so it survives restarts and is shared by every process. When the file is absent
intake is on, unless PROCINTEL_INTAKE_DEFAULT=off (the container stack sets it): a fresh install then starts with intake
off, and switching it on for the first time, with no data stored yet, queues the full build (first_build below).
"""
from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timezone

from procintel.core import paths

# Job kinds that read from a source or write fetched data: held while intake is off
INTAKE_JOBS = frozenset({"detect_changes", "pipeline_batch", "pipeline_batch_light", "refresh", "sync"})
RETRY_AFTER = 300   # seconds a refused webhook sender is asked to wait


class IntakePaused(RuntimeError):
    """Raised when something would take data in while intake is off."""


def default_on() -> bool:
    """Intake before anyone has switched it: on, unless PROCINTEL_INTAKE_DEFAULT is off (or 0, false, no)."""
    return (os.environ.get("PROCINTEL_INTAKE_DEFAULT") or "on").strip().lower() not in ("off", "0", "false", "no")


def state() -> dict:
    """{"on": bool, "by": who changed it, "at": when (ISO, UTC), "reason": optional text}; on by default (see default_on)."""
    try:
        d = json.loads(paths.INTAKE_FILE.read_text())
    except (FileNotFoundError, ValueError):
        return {"on": default_on(), "by": None, "at": None, "reason": None}
    return {"on": bool(d.get("on", default_on())), "by": d.get("by"), "at": d.get("at"), "reason": d.get("reason")}


def is_on() -> bool:
    return state()["on"]


def set_on(on: bool, by: str | None, reason: str | None = None) -> dict:
    """Switch intake on or off; written atomically, so a reader never sees half a file."""
    d = {"on": bool(on), "by": by, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
         "reason": (reason or "").strip()[:300] or None}
    paths.INTAKE_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=paths.INTAKE_FILE.parent, prefix=".intake-")
    with os.fdopen(fd, "w") as f:
        json.dump(d, f)
    os.replace(tmp, paths.INTAKE_FILE)
    return d


def message(what: str) -> str:
    s = state()
    who = f" by {s['by']}" if s["by"] else ""
    why = f": {s['reason']}" if s["reason"] else ""
    return f"{what} refused: data intake is switched off{who} since {s['at']}{why}"


def require_on(what: str) -> None:
    """Raise IntakePaused (with who switched it off, when and why) unless intake is on."""
    if not is_on():
        raise IntakePaused(message(what))


FIRST_BUILD_REPORTS = 120   # completion reports listed by the first build (the weekly refresh keeps the ones it knows)


def has_data() -> bool:
    """Whether the database already holds documents. False when it is missing, empty or unreadable."""
    from procintel.core import db
    try:
        con = db.connect(read_only=True)
        try:
            return bool(con.execute("SELECT count(*) FROM documents").fetchone()[0])
        finally:
            con.close()
    except Exception:  # noqa: BLE001 - no database yet is the case this exists for
        return False


def first_build(by: str | None = None) -> str | None:
    """Queue the full data build (fetch, tables, chunks, embeddings, tags, models) when intake is on and nothing is stored.

    Returns the job id, or None when intake is off, data already exists, or a refresh is already queued or running.
    """
    if not is_on() or has_data():
        return None
    from procintel.jobs import store
    n = int(os.environ.get("PROCINTEL_FIRST_BUILD_ICRS") or FIRST_BUILD_REPORTS)
    return store.enqueue("refresh", f"first build: data intake switched on{' by ' + by if by else ''}, nothing stored yet",
                         {"fetch": True, "n_icrs": n}, priority="high")
