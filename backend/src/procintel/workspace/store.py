"""Everything a user saves in the workspace, one row per record in the app database. A data sync never touches it.

A record belongs to one user and is visible only to that user: there is no sharing yet.
"""
from __future__ import annotations

import base64
import json
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from procintel.core import appdb
from procintel.workspace.errors import Problem, invalid, not_found

MAX_PER_KIND = 5000
_LOCK = threading.RLock()    # one writer at a time, so a read-then-write (ETag, duplicate check) cannot interleave


@contextmanager
def locked():
    with _LOCK:
        yield


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


@contextmanager
def _db():
    with appdb.connect() as con:
        con.execute("CREATE TABLE IF NOT EXISTS workspace_items (id VARCHAR PRIMARY KEY, kind VARCHAR, owner VARCHAR, "
                    "created_at VARCHAR, updated_at VARCHAR, body JSON)")
        yield con


def _record(row: tuple) -> dict:
    return {**json.loads(row[3]), "id": row[0], "created_at": row[1], "updated_at": row[2]}


def all_of(kind: str, owner: str) -> list[dict]:
    """Newest change first."""
    with _db() as con:
        rows = con.execute("SELECT id, created_at, updated_at, body FROM workspace_items WHERE kind = ? AND owner = ? "
                           "ORDER BY updated_at DESC, id", [kind, owner]).fetchall()
    return [_record(r) for r in rows]


def get(kind: str, owner: str, item_id: str, what: str | None = None) -> dict:
    with _db() as con:
        row = con.execute("SELECT id, created_at, updated_at, body FROM workspace_items WHERE kind = ? AND owner = ? AND id = ?",
                          [kind, owner, item_id]).fetchone()
    if not row:
        raise not_found(what or kind.replace("_", " "))
    return _record(row)


def anyones(kind: str, item_id: str) -> list[tuple[str, dict]]:
    """(owner, record) whoever owns it. Only for what is shared by naming people, as reviews are; the caller checks."""
    with _db() as con:
        rows = con.execute("SELECT id, created_at, updated_at, body, owner FROM workspace_items WHERE kind = ? AND id = ?",
                           [kind, item_id]).fetchall()
    return [(r[4], _record(r)) for r in rows]


def create(kind: str, owner: str, body: dict) -> dict:
    item_id, at = f"{kind.replace('_', '-')}-{uuid.uuid4().hex[:12]}", now()
    with _db() as con:
        held = con.execute("SELECT count(*) FROM workspace_items WHERE kind = ? AND owner = ?", [kind, owner]).fetchone()[0]
        if held >= MAX_PER_KIND:
            raise Problem(409, "too_many", f"You already have {MAX_PER_KIND} of these; delete some first")
        con.execute("INSERT INTO workspace_items VALUES (?, ?, ?, ?, ?, ?)", [item_id, kind, owner, at, at, json.dumps(body)])
    return {**body, "id": item_id, "created_at": at, "updated_at": at}


def update(kind: str, owner: str, item_id: str, changes: dict) -> dict:
    with _LOCK:
        current = get(kind, owner, item_id)
        body = {k: v for k, v in {**current, **changes}.items() if k not in ("id", "created_at", "updated_at")}
        at = now()
        with _db() as con:
            con.execute("UPDATE workspace_items SET body = ?, updated_at = ? WHERE id = ?", [json.dumps(body), at, item_id])
    return {**body, "id": item_id, "created_at": current["created_at"], "updated_at": at}


def delete(kind: str, owner: str, item_id: str) -> None:
    with _LOCK:
        get(kind, owner, item_id)
        with _db() as con:
            con.execute("DELETE FROM workspace_items WHERE id = ?", [item_id])


def encode(position: int) -> str:
    return base64.urlsafe_b64encode(str(position).encode()).decode()


def decode(cursor: str) -> int:
    try:
        position = int(base64.urlsafe_b64decode(cursor.encode()).decode())
    except (ValueError, UnicodeDecodeError):
        position = -1
    if position < 0:
        raise invalid("cursor", "use the next_cursor of the previous page")
    return position


def page(items: list, cursor: str | None, limit: int) -> dict:
    start = decode(cursor) if cursor else 0
    end = start + limit
    return {"items": items[start:end], "next_cursor": encode(end) if end < len(items) else None}
