"""Where the specialist is in the journey for a package: one status per step."""
from __future__ import annotations

from datetime import datetime, timezone

from procintel.journey import store

store.register("""CREATE TABLE IF NOT EXISTS step_state (package_id VARCHAR, step INTEGER, status VARCHAR, changed_by VARCHAR, changed_at TIMESTAMP)""")

STATUSES = ("not_started", "in_progress", "done")


def project_of(package_id: str) -> str:
    """The project id part of a package id (`P181295/SB-HCC-458890-CS-CDS` -> `P181295`)."""
    return package_id.split("/", 1)[0]


def set(package_id: str, step: int, status: str, user: str | None) -> None:
    if status not in STATUSES:
        raise ValueError(f"status must be one of {', '.join(STATUSES)}")
    if step not in range(1, 9):
        raise ValueError("step must be 1 to 8")
    con = store.connect()
    try:
        con.execute("DELETE FROM step_state WHERE package_id = ? AND step = ?", [package_id, step])
        con.execute("INSERT INTO step_state VALUES (?, ?, ?, ?, ?)", [package_id, step, status, user, datetime.now(timezone.utc).replace(tzinfo=None)])
    finally:
        con.close()


def get(package_id: str) -> dict[int, dict]:
    con = store.connect()
    try:
        rows = con.execute("SELECT step, status, changed_by, changed_at FROM step_state WHERE package_id = ?", [package_id]).fetchall()
    finally:
        con.close()
    return {s: {"status": st, "changedBy": by, "changedAt": at.isoformat(timespec="seconds") + "Z"} for s, st, by, at in rows}
