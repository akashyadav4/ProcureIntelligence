"""The app database: what people enter and save. A data sync never touches it."""
from __future__ import annotations

import threading
from contextlib import contextmanager

from procintel.core import db, paths

_LOCK = threading.RLock()


@contextmanager
def connect():
    """One connection at a time: DuckDB fails a connect that runs while another thread is closing the same file."""
    with _LOCK:
        paths.APP_DB.parent.mkdir(parents=True, exist_ok=True)
        con = db.connect(paths.APP_DB)
        try:
            yield con
        finally:
            con.close()
