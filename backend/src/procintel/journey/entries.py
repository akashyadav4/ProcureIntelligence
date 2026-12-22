"""What the specialist typed in a step whose checks run on a form (3 the plan row, 4 the bidding document facts), kept so a reload does not lose it."""
from __future__ import annotations

import json
from datetime import datetime, timezone

from procintel.journey import store

store.register("""CREATE TABLE IF NOT EXISTS step_entry (package_id VARCHAR, step INTEGER, body VARCHAR, saved_by VARCHAR, saved_at TIMESTAMP)""")


def save(package_id: str, step: int, body: dict, user: str | None) -> None:
    con = store.connect()
    try:
        con.execute("DELETE FROM step_entry WHERE package_id = ? AND step = ?", [package_id, step])
        con.execute("INSERT INTO step_entry VALUES (?, ?, ?, ?, ?)", [package_id, step, json.dumps(body), user, datetime.now(timezone.utc).replace(tzinfo=None)])
    finally:
        con.close()


def get(package_id: str, step: int) -> dict | None:
    con = store.connect()
    try:
        row = con.execute("SELECT body FROM step_entry WHERE package_id = ? AND step = ?", [package_id, step]).fetchone()
    finally:
        con.close()
    return json.loads(row[0]) if row else None
