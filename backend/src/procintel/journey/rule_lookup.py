"""Which rules apply at a step (C15): the paragraphs of the Regulations and the Bank Procedure a specialist needs, in plain words, with the page to open.

The rules are in rules/lookup.json, each written from the paragraph it cites. Whether one applies to a package is worked out from what the specialist entered (the plan row and
the bidding document) and never guessed: a condition PRISM has no fact for gives "depends", as does a rule whose condition PRISM cannot judge (no "if").
"""
from __future__ import annotations

import json
from functools import lru_cache

from procintel.journey import entries, methods
from procintel.journey.rulepack import RULES_DIR

PLAN, BIDDING = 3, 4
CATEGORY = {"CW": "works", "GO": "goods", "NC": "non-consulting", "CS": "consulting"}


@lru_cache(maxsize=1)
def _data() -> dict:
    return json.loads((RULES_DIR / "lookup.json").read_text())


def note() -> str:
    return _data()["note"]


def _holds(name: str, wanted, facts: dict) -> bool | None:
    """Whether one condition holds; None when PRISM does not have the fact."""
    if name == "minUsd":
        cost = facts.get("estimatedCostUsd")
        return None if cost is None else cost >= wanted
    if name == "notDirect":
        method = methods.code(facts.get("method"))
        return True if method is None else method != "DIR"
    if name == "notCategory":
        category = facts.get("category")
        return None if category is None else category != wanted
    value = facts.get(name)
    if value is None or (name == "competition" and value == "limited"):    # limited competition can be international or national
        return None
    return value == wanted


def _applies(conditions: dict | None, facts: dict) -> str:
    if conditions is None:
        return "depends"
    held = [_holds(name, wanted, facts) for name, wanted in conditions.items()]
    return "no" if False in held else "depends" if None in held else "yes"


def rules(facts: dict) -> list[dict]:
    documents = _data()["documents"]
    out = []
    for r in _data()["rules"]:
        d = documents[r["document"]]
        source = {k: d[k] for k in ("document", "edition", "effective")} | {"paragraph": r["paragraph"], "page": r["page"], "url": f"{d['url']}#page={r['page']}" if d["url"] else None}
        out.append({k: r[k] for k in ("id", "steps", "title", "says", "when", "checks", "words")} | {"applies": _applies(r.get("if"), facts), "source": source})
    return out


def _category(package_id: str) -> str | None:
    """Works, goods or services, as the World Bank notices of the package say; None when they do not or disagree."""
    from procintel.core import db
    try:
        con = db.connect(read_only=True)
        try:
            groups = {g for (g,) in con.execute("SELECT DISTINCT proc_group FROM notice_m WHERE package_id = ? AND proc_group IS NOT NULL", [package_id]).fetchall()}
        finally:
            con.close()
    except Exception:   # no data yet
        return None
    return CATEGORY.get(groups.pop()) if len(groups) == 1 else None


def facts_of(package_id: str, review_type: str | None = None, method: str | None = None) -> dict:
    """What PRISM knows about the package: the bidding document over the plan row, which is over what the page passes."""
    plan, document = entries.get(package_id, PLAN) or {}, entries.get(package_id, BIDDING) or {}
    facts = {"reviewType": review_type or plan.get("reviewType"), "method": document.get("method") or plan.get("method") or method,
             "competition": document.get("competition") or plan.get("competition"), "estimatedCostUsd": plan.get("estimatedCostUsd"), "envelopes": document.get("envelopes"),
             "category": _category(package_id)}
    return {k: v.strip().lower() if k in ("reviewType", "competition") and isinstance(v, str) else v for k, v in facts.items() if v not in (None, "")}


def run(package_id: str, review_type: str | None = None, method: str | None = None) -> dict:
    facts = facts_of(package_id, review_type, method)
    return {"packageId": package_id, "facts": facts, "note": note(), "rules": rules(facts)}
