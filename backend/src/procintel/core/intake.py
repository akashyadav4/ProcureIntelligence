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

The state lives in data/intake.json (absent: on), so it survives restarts and is shared by every process.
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


def state() -> dict:
    """{"on": bool, "by": who changed it, "at": when (ISO, UTC), "reason": optional text}; on when never set."""
    try:
        d = json.loads(paths.INTAKE_FILE.read_text())
    except (FileNotFoundError, ValueError):
        return {"on": True, "by": None, "at": None, "reason": None}
    return {"on": bool(d.get("on", True)), "by": d.get("by"), "at": d.get("at"), "reason": d.get("reason")}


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
