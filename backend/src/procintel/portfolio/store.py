"""Assignments an admin sets: who looks after which project or contract. The public data does not say this for contracts."""
from __future__ import annotations

import threading

from procintel.core import db, paths

KINDS = ("project", "contract")
_CREATE = threading.Lock()    # requests arriving together must not create the table at the same time: DuckDB refuses


def _connect():
    paths.APP_DB.parent.mkdir(parents=True, exist_ok=True)
    con = db.connect(paths.APP_DB)
    with _CREATE:
        con.execute("CREATE TABLE IF NOT EXISTS assignments (username VARCHAR, kind VARCHAR, entity_id VARCHAR, "
                    "PRIMARY KEY (username, kind, entity_id))")
    return con


def assigned(username: str, kind: str) -> list[str]:
    con = _connect()
    try:
        return [r[0] for r in con.execute("SELECT entity_id FROM assignments WHERE username = ? AND kind = ? ORDER BY 1",
                                          [username, kind]).fetchall()]
    finally:
        con.close()


def replace(username: str, kind: str, ids: list[str]) -> list[str]:
    con = _connect()
    try:
        con.execute("BEGIN")
        con.execute("DELETE FROM assignments WHERE username = ? AND kind = ?", [username, kind])
        for entity in sorted(set(ids)):
            con.execute("INSERT INTO assignments VALUES (?, ?, ?)", [username, kind, entity])
        con.execute("COMMIT")
    finally:
        con.close()
    return assigned(username, kind)
