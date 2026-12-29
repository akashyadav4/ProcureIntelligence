"""Assignments an admin sets: who looks after which project or contract. The public data does not say this for contracts."""
from __future__ import annotations

from contextlib import contextmanager

from procintel.core import appdb

KINDS = ("project", "contract")


@contextmanager
def _connect():
    with appdb.connect() as con:
        con.execute("CREATE TABLE IF NOT EXISTS assignments (username VARCHAR, kind VARCHAR, entity_id VARCHAR, "
                    "PRIMARY KEY (username, kind, entity_id))")
        yield con


def assigned(username: str, kind: str) -> list[str]:
    with _connect() as con:
        return [r[0] for r in con.execute("SELECT entity_id FROM assignments WHERE username = ? AND kind = ? ORDER BY 1",
                                          [username, kind]).fetchall()]


def replace(username: str, kind: str, ids: list[str]) -> list[str]:
    with _connect() as con:
        con.execute("BEGIN")
        con.execute("DELETE FROM assignments WHERE username = ? AND kind = ?", [username, kind])
        for entity in sorted(set(ids)):
            con.execute("INSERT INTO assignments VALUES (?, ?, ?)", [username, kind, entity])
        con.execute("COMMIT")
    return assigned(username, kind)
