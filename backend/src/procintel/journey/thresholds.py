"""R-01 long-form PPSD, R-02 Bank prior review, R-03 OPRC level. The figures are in rules/thresholds.json (US$ millions).

A `flag` means the threshold is met (the route applies); `pass` means it is not. Cost counts "at or above". A missing cost, risk rating or an
unknown category gives `not_checkable`; nothing is assumed.
"""
from __future__ import annotations

from procintel.journey import findings, rulepack

CATEGORIES = ("works", "goods", "non_consulting", "consulting_firm", "consulting_individual", "un_agency")
RISKS = ("low", "moderate", "substantial", "high")
MILLION = 1_000_000


def _missing(rule_id: str, category: str, cost_usd: float | None, risk: str | None, needs_risk: bool = True) -> dict | None:
    if category not in CATEGORIES:
        return findings.make(rule_id, "not_checkable", f"Unknown contract category '{category}'; use one of {', '.join(CATEGORIES)}.")
    if cost_usd is None:
        return findings.make(rule_id, "not_checkable", "No estimated cost, so the threshold cannot be checked.")
    if needs_risk and risk not in RISKS:
        return findings.make(rule_id, "not_checkable", "No procurement risk rating (low, moderate, substantial or high); a risk register score does not count.")
    return None


def _result(rule_id: str, category: str, cost_usd: float, risk: str | None, threshold: float, met_text: str, not_met_text: str) -> dict:
    met = cost_usd >= threshold * MILLION
    return findings.make(rule_id, "flag" if met else "pass", met_text if met else not_met_text,
                         {"category": category, "costUsd": cost_usd, "risk": risk, "thresholdUsdMillions": threshold})


def _by_risk(order: list[str], row: list[float], risk: str) -> float:
    return row[order.index(risk)]


def long_form_required(category: str, cost_usd: float | None, risk: str | None) -> dict:
    if category == "un_agency":
        return findings.make("R-01", "not_checkable", "Table I has no row for contracts with UN agencies.")
    if (m := _missing("R-01", category, cost_usd, risk)):
        return m
    t = rulepack.get().thresholds["table_I"]
    row = {"works": "works", "goods": "goods_it_non_consulting", "non_consulting": "goods_it_non_consulting"}.get(category, "consulting")
    limit = _by_risk(t["order"], t[row], risk)
    return _result("R-01", category, cost_usd, risk, limit, "A long-form PPSD is required: the contract is at or above the Table I threshold for this risk rating.",
                   "Below the Table I threshold; the short-form PPSD is the default.")


def prior_review(category: str, cost_usd: float | None, risk: str | None) -> dict:
    if category == "un_agency":
        return findings.make("R-02", "flag", "The selection of UN agencies is subject to Bank prior review at any value (Annex I, 3.3(d)).",
                             {"category": category, "costUsd": cost_usd, "risk": risk})
    if (m := _missing("R-02", category, cost_usd, risk)):
        return m
    t = rulepack.get().thresholds["table_1"]
    row = {"goods": "goods_it_non_consulting", "non_consulting": "goods_it_non_consulting"}.get(category, category)
    limit = _by_risk(t["order"], t[row], risk)
    return _result("R-02", category, cost_usd, risk, limit, "Subject to Bank prior review: at or above the Table 1 threshold for this risk rating.",
                   "Below the Bank prior review threshold (Table 1). Prior review still applies at any value in the cases of Annex I, 3.3 (for example contract negotiations, competitive dialogue, best and final offer) and where the Bank has set other thresholds (3.4(b)).")


def oprc_level(category: str, cost_usd: float | None, risk: str | None) -> dict:
    works = category == "works"
    if (m := _missing("R-03", category, cost_usd, risk, needs_risk=works)):
        return m
    t = rulepack.get().thresholds["table_2"]
    limit = t["works"][risk] if works else t["other"]
    return _result("R-03", category, cost_usd, risk, limit,
                   "OPRC level: the Task Team Leader submits the PPSD and the procurement risk rating to the Chief Procurement Officer, whose review and clearance "
                   "are due within 7 Business Days of submission.",
                   "Below the OPRC clearance threshold (Table 2).")
