"""A short-lived cache for the finished answers of the monitoring and package views.

`views.projects()` takes over a second for 30 projects and `GET /v1/packages/{id}` about 1 to 3 seconds, because each computes a forecast per
active package (and, for a package, a similarity search). The inputs change only when the data is refreshed or the status rules are edited, so a
finished answer is kept for PROCINTEL_VIEWS_CACHE_SECONDS (default 60; 0 switches the cache off) and dropped sooner when any of these changes:

    the database in use · the data version (bumped when a refresh finishes, procintel.jobs.store) · the status-rules file · today's date

Each process keeps its own cache (no shared service to run), so a replica notices a refresh by the data version, and at worst serves an answer
that is PROCINTEL_VIEWS_CACHE_SECONDS old. Answers are copied on the way in and out, so a caller that changes one cannot change the cache.
A missing result (None: an unknown id) is never cached.
"""
from __future__ import annotations

import copy
import os
import threading
import time
from collections import OrderedDict
from datetime import date
from typing import Any, Callable

from procintel.core import paths, shared_state

MAX_ENTRIES = 512
_store: OrderedDict[tuple, tuple[float, Any]] = OrderedDict()
_lock = threading.Lock()
hits = misses = 0


def ttl() -> float:
    try:
        return float(os.environ.get("PROCINTEL_VIEWS_CACHE_SECONDS", "60"))
    except ValueError:
        return 60.0


def version() -> tuple:
    from procintel.jobs import store as jobs_store
    try:
        data = jobs_store.data_version()
    except Exception:   # noqa: BLE001 - no job database yet: the other parts of the key still apply
        data = None
    return (str(paths.DB_PATH), data, shared_state.signature(paths.STATUS_RULES), date.today().isoformat())


def memo(namespace: str, key: Any, compute: Callable[[], Any]) -> Any:
    """compute() once per (namespace, key, version) within the time to live; later calls get a copy of the kept answer."""
    global hits, misses
    seconds = ttl()
    if seconds <= 0:
        return compute()
    k = (namespace, key, version())
    now = time.monotonic()
    with _lock:
        hit = _store.get(k)
        if hit and hit[0] > now:
            _store.move_to_end(k)
            hits += 1
            return copy.deepcopy(hit[1])
    misses += 1
    value = compute()
    if value is not None:
        with _lock:
            _store[k] = (now + seconds, copy.deepcopy(value))
            _store.move_to_end(k)
            while len(_store) > MAX_ENTRIES:
                _store.popitem(last=False)
    return value


def clear() -> None:
    global hits, misses
    with _lock:
        _store.clear()
        hits = misses = 0
