"""Where files live. PROCINTEL_DATA_DIR (default: backend/data) holds the serving store, accounts and the sync log."""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]                 # src/procintel/core/paths.py -> backend
DATA_DIR = Path(os.environ.get("PROCINTEL_DATA_DIR") or ROOT / "data").expanduser()
DB_PATH = DATA_DIR / "prism.duckdb"                        # the gold tables, copied from the data source by the sync
AUTH_DB = DATA_DIR / "auth.duckdb"                         # accounts and sessions
OPS_DB = DATA_DIR / "ops.duckdb"                           # sync log
APP_DB = DATA_DIR / "app.duckdb"                           # what people enter (assignments); a sync never touches it
