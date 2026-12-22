"""The shape of a finding: what a rule found, which rule and edition said so, and what to do about it."""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone

from procintel.journey import rulepack, store

store.register("""CREATE TABLE IF NOT EXISTS finding (id VARCHAR, scope_kind VARCHAR, scope_id VARCHAR, step INTEGER, subject VARCHAR,
               body VARCHAR, decision VARCHAR, reason VARCHAR, decided_by VARCHAR, decided_at TIMESTAMP, created_at TIMESTAMP)""")

RESULTS = ("pass", "flag", "not_checkable")


def make(rule_id: str, result: str, message: str, values: dict | None = None, action: str = "", subject: str = "") -> dict:
    if result not in RESULTS:
        raise ValueError(f"result must be one of {', '.join(RESULTS)}")
    pack = rulepack.get()
    return {"rule_id": rule_id, "rule_pack_version": pack.version, "result": result, "message": message,
            "values": values or {}, "source": pack.rule(rule_id)["source"], "action": action, "subject": subject}


DECISIONS = ("accept", "edit", "reject")


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _iso(t: datetime | None) -> str | None:
    return t.isoformat(timespec="seconds") + "Z" if t else None


def _public(row: tuple) -> dict:
    fid, kind, scope, step, body, decision, reason, by, at = row
    f = json.loads(body)
    return {"id": fid, "scope": {"kind": kind, "id": scope}, "step": step, "ruleId": f["rule_id"], "rulePackVersion": f["rule_pack_version"],
            "result": f["result"], "message": f["message"], "values": f["values"], "source": f["source"], "action": f["action"],
            "subject": f["subject"], "decision": decision, "reason": reason, "decidedBy": by, "decidedAt": _iso(at)}


_COLUMNS = "id, scope_kind, scope_id, step, body, decision, reason, decided_by, decided_at"


def replace(scope_kind: str, scope_id: str, step: int, items: list[dict]) -> list[dict]:
    """Store a run's findings for one scope and step in place of the previous run's. A decision carries over when the rule, subject, result and
    message are unchanged; a changed finding starts undecided."""
    con = store.connect()
    try:
        old = {}
        for row in con.execute(f"SELECT {_COLUMNS} FROM finding WHERE scope_kind = ? AND scope_id = ? AND step = ?", [scope_kind, scope_id, step]).fetchall():
            f = json.loads(row[4])
            if row[5]:
                old[(f["rule_id"], f["subject"], f["result"], f["message"])] = row
        con.execute("DELETE FROM finding WHERE scope_kind = ? AND scope_id = ? AND step = ?", [scope_kind, scope_id, step])
        now = _now()
        for i, f in enumerate(items):
            kept = old.get((f["rule_id"], f["subject"], f["result"], f["message"]))
            con.execute("INSERT INTO finding VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        [uuid.uuid4().hex[:12], scope_kind, scope_id, step, f["subject"], json.dumps(f),
                         kept[5] if kept else None, kept[6] if kept else None, kept[7] if kept else None, kept[8] if kept else None, now + timedelta(microseconds=i)])
    finally:
        con.close()
    return for_scope(scope_kind, scope_id, step)


def for_scope(scope_kind: str, scope_id: str, step: int | None = None) -> list[dict]:
    con = store.connect()
    try:
        sql, args = f"SELECT {_COLUMNS} FROM finding WHERE scope_kind = ? AND scope_id = ?", [scope_kind, scope_id]
        if step is not None:
            sql, args = sql + " AND step = ?", args + [step]
        rows = con.execute(sql + " ORDER BY step, created_at, id", args).fetchall()
    finally:
        con.close()
    return [_public(r) for r in rows]


def open_count(scope_kind: str, scope_id: str, step: int | None = None) -> int:
    return sum(1 for f in for_scope(scope_kind, scope_id, step) if f["decision"] is None and f["result"] != "pass")


def decide(finding_id: str, decision: str, reason: str, user: str | None) -> dict:
    """Record the specialist's decision on a finding. ValueError for an unknown decision or no reason with edit or reject; LookupError for no such finding."""
    if decision not in DECISIONS:
        raise ValueError(f"decision must be one of {', '.join(DECISIONS)}")
    if decision != "accept" and not (reason or "").strip():
        raise ValueError("give a reason when you edit or reject a finding")
    con = store.connect()
    try:
        if not con.execute("SELECT 1 FROM finding WHERE id = ?", [finding_id]).fetchone():
            raise LookupError(finding_id)
        con.execute("UPDATE finding SET decision = ?, reason = ?, decided_by = ?, decided_at = ? WHERE id = ?",
                    [decision, reason or "", user, _now(), finding_id])
        row = con.execute(f"SELECT {_COLUMNS} FROM finding WHERE id = ?", [finding_id]).fetchone()
    finally:
        con.close()
    return _public(row)
