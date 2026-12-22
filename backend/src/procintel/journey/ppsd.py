"""The PPSD record of a project (docs/proposal/ppsd-rule-pack-spec.md, 4.1 and 4.2): what the strategy decided, as data, with the words each value came from.

Every save makes a new version; none is overwritten. A value without its source words is rejected, never kept unsourced.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from procintel.journey import store
from procintel.journey.validators import Iso

store.register("""CREATE TABLE IF NOT EXISTS ppsd (project_id VARCHAR, version INTEGER, body VARCHAR, created_by VARCHAR, created_at TIMESTAMP)""")

Category = Literal["works", "goods", "non_consulting", "consulting_firm", "consulting_individual", "un_agency"]
Risk = Literal["low", "moderate", "substantial", "high"]


class _Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class Sourced(_Model):
    value: str | bool
    source_text: str = Field(min_length=1)


class SourcedRisk(_Model):
    value: Risk
    source_text: str = Field(min_length=1)


class SourcedEmm(_Model):
    value: Literal["planned", "not_planned", "not_stated"]
    source_text: str = Field(min_length=1)


class SourcedLabour(_Model):
    value: Literal["present", "absent", "not_applicable", "not_stated"]
    source_text: str = Field(min_length=1)


class SourcedBool(_Model):
    value: bool
    source_text: str = Field(min_length=1)


class Contract(_Model):
    title: str = Field(min_length=1)
    category: Category
    estimated_cost_usd: float | None = None
    risk_rating: Risk | None = None
    bank_oversight: Literal["prior", "post"] | None = None
    competition: Literal["international", "national", "open", "limited", "direct"] | None = None
    selection_method: str | None = None
    evaluation_method: str | None = None
    envelopes: Literal["single", "two"] | None = None
    rated_criteria_weight_percent: float | None = None
    exemption: Literal["pharmaceutical", "vaccine", "commodity"] | None = None
    justification: str | None = None
    low_value_low_risk: bool = False
    source_text: str = Field(min_length=1)


class PpsdBody(_Model):
    form: Literal["short", "long"]
    document_date: Iso | None = None
    overall_risk_rating: SourcedRisk | None = None
    early_market_engagement: SourcedEmm | None = None
    rated_criteria_described: SourcedBool | None = None
    local_labour_assessment: SourcedLabour | None = None
    covers_months: int | None = None
    source_document_id: str | None = None
    contracts: list[Contract] = []


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _record(project_id: str, version: int, body: dict, user: str | None, at: datetime) -> dict:
    contracts = [{"id": f"{project_id}:{version}:{i}", "rowNo": i, **c} for i, c in enumerate(body.get("contracts", []), 1)]
    return {"projectId": project_id, "version": version, **{k: v for k, v in body.items() if k != "contracts"},
            "contracts": contracts, "createdBy": user, "createdAt": at.isoformat(timespec="seconds") + "Z"}


def save(project_id: str, body: dict, user: str | None) -> dict:
    """The new version of the project's PPSD. ValueError when the body breaks the schema (a value without source words, an unknown enum)."""
    clean = PpsdBody.model_validate(body).model_dump(by_alias=True, exclude_none=True)
    con = store.connect()
    try:
        version = (con.execute("SELECT max(version) FROM ppsd WHERE project_id = ?", [project_id]).fetchone()[0] or 0) + 1
        at = _now()
        con.execute("INSERT INTO ppsd VALUES (?, ?, ?, ?, ?)", [project_id, version, json.dumps(clean), user, at])
    finally:
        con.close()
    return _record(project_id, version, clean, user, at)


def history(project_id: str) -> list[dict]:
    con = store.connect()
    try:
        rows = con.execute("SELECT version, body, created_by, created_at FROM ppsd WHERE project_id = ? ORDER BY version DESC", [project_id]).fetchall()
    finally:
        con.close()
    return [_record(project_id, v, json.loads(b), u, a) for v, b, u, a in rows]


def current(project_id: str) -> dict | None:
    rows = history(project_id)
    return rows[0] if rows else None
