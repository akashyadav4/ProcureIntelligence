"""Edits saved on the Settings page must reach every replica.

An admin's edit is written to a file in the data folder and applied inside the process that served the request. With several API replicas
and workers sharing that folder (an Azure Files share), a process that did not serve the edit would go on with the old value until it
restarted. So each process remembers the signature (modification time and size) of the saved files it has applied, and at most every
CHECK_SECONDS re-applies any that another process changed. Two files need this, because their values are copied into the process:
the saved settings (config.json) and the model API keys (model_keys.json). The others (rules, connectors, the intake switch, prompts,
provider keys, status rules, the plan checklist) are read from their file on every use and need nothing.

A change made without "save" stays in its own process by design; saving it shares it. With one process nothing happens beyond a stat call
every few seconds. Applying never raises: a failure is logged and tried again at the next change.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

log = logging.getLogger("procintel.shared_state")

CHECK_SECONDS = float(os.environ.get("PROCINTEL_SHARED_STATE_SECONDS", "2"))


@dataclass
class Watch:
    name: str
    path: Callable[[], Path]
    apply: Callable[[], object]
    seen: tuple | None = None


_watches: dict[str, Watch] = {}
_lock = threading.Lock()
_last = 0.0


def signature(p: Path) -> tuple | None:
    """(modified time in ns, size), or None when the file does not exist."""
    try:
        st = p.stat()
        return (st.st_mtime_ns, st.st_size)
    except OSError:
        return None


def watch(name: str, path: Callable[[], Path], apply: Callable[[], object]) -> None:
    """Watch a saved file. What is on disk now counts as already applied (the process has just loaded it at startup)."""
    with _lock:
        _watches[name] = Watch(name, path, apply, signature(path()))


def applied(name: str) -> None:
    """This process has just written the file itself: do not apply it again."""
    with _lock:
        if (w := _watches.get(name)) is not None:
            w.seen = signature(w.path())


def refresh(force: bool = False) -> list[str]:
    """Re-apply the watched files another process changed since they were last applied here (at most every CHECK_SECONDS unless forced).
    Returns the names re-applied."""
    global _last
    now = time.monotonic()
    if not force and now - _last < CHECK_SECONDS:
        return []
    changed: list[str] = []
    with _lock:
        _last = now
        for w in _watches.values():
            sig = signature(w.path())
            if sig == w.seen:
                continue
            w.seen = sig                        # even when applying fails: it is retried at the next change, not every request
            try:
                w.apply()
                changed.append(w.name)
            except Exception:                   # noqa: BLE001 - a bad file must not break a request
                log.exception("shared state: could not apply %s", w.name)
    if changed:
        log.info("shared state: applied %s changed by another process", ", ".join(changed))
    return changed


def register_defaults() -> None:
    """Watch the saved settings and the model keys (idempotent). Imported here, not at the top: these modules import this one."""
    from procintel.api import config, model_keys
    watch("config", lambda: config.SAVED, config.reload_saved)
    watch("model_keys", model_keys.path, model_keys.reload)


def clear() -> None:
    """Forget every watch (tests)."""
    global _last
    with _lock:
        _watches.clear()
        _last = 0.0
