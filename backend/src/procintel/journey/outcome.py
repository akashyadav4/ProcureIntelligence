"""Step 8, learn from the outcome: planned against actual dates per milestone, the interventions taken and what came of them, stored as a labelled case.
Also the useful / not useful ratings of findings and briefs (C10)."""
from __future__ import annotations

import json
import uuid
from datetime import date, datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from procintel.journey import store
from procintel.journey.validators import Iso

store.register("""CREATE TABLE IF NOT EXISTS outcome (package_id VARCHAR, body VARCHAR, saved_by VARCHAR, saved_at TIMESTAMP)""")
store.register("""CREATE TABLE IF NOT EXISTS finding_feedback (id VARCHAR, target_kind VARCHAR, target_id VARCHAR, rating VARCHAR, comment VARCHAR,
               created_by VARCHAR, created_at TIMESTAMP)""")



class Milestone(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1)
    planned: Iso | None = None
    actual: Iso | None = None


class Intervention(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: Iso
    what: str = Field(min_length=1)
    result: str = Field(min_length=1)


class OutcomeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    milestones: list[Milestone] = []
    interventions: list[Intervention] = []


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _with_variance(body: dict) -> dict:
    for m in body.get("milestones", []):
        m["varianceDays"] = (date.fromisoformat(m["actual"]) - date.fromisoformat(m["planned"])).days if m.get("planned") and m.get("actual") else None
    return body


def save(package_id: str, body: dict, user: str | None, benchmark: dict | None = None) -> dict:
    """ValueError for a milestone date that is not a date or an intervention without what or result."""
    clean = OutcomeBody.model_validate(body).model_dump(exclude_none=True)
    clean = _with_variance({**clean, "milestones": clean.get("milestones", []), "interventions": clean.get("interventions", [])})
    clean["benchmark"] = benchmark
    con = store.connect()
    try:
        con.execute("DELETE FROM outcome WHERE package_id = ?", [package_id])
        con.execute("INSERT INTO outcome VALUES (?, ?, ?, ?)", [package_id, json.dumps(clean), user, _now()])
    finally:
        con.close()
    return {"packageId": package_id, **clean, "savedBy": user}


def get(package_id: str) -> dict | None:
    con = store.connect()
    try:
        row = con.execute("SELECT body, saved_by, saved_at FROM outcome WHERE package_id = ?", [package_id]).fetchone()
    finally:
        con.close()
    return {"packageId": package_id, **json.loads(row[0]), "savedBy": row[1], "savedAt": row[2].isoformat(timespec="seconds") + "Z"} if row else None


class Rating(BaseModel):
    model_config = ConfigDict(extra="forbid")
    targetKind: Literal["finding", "brief"]
    targetId: str = Field(min_length=1)
    rating: Literal["useful", "not_useful"]
    comment: str = ""


def rate(body: dict, user: str | None) -> dict:
    r = Rating.model_validate(body)
    con = store.connect()
    try:
        con.execute("INSERT INTO finding_feedback VALUES (?, ?, ?, ?, ?, ?, ?)", [uuid.uuid4().hex[:12], r.targetKind, r.targetId, r.rating, r.comment, user, _now()])
    finally:
        con.close()
    return r.model_dump()


def ratings(target_kind: str, target_id: str) -> list[dict]:
    con = store.connect()
    try:
        rows = con.execute("SELECT rating, comment, created_by FROM finding_feedback WHERE target_kind = ? AND target_id = ? ORDER BY created_at", [target_kind, target_id]).fetchall()
    finally:
        con.close()
    return [{"rating": r, "comment": c, "createdBy": u} for r, c, u in rows]
