"""Step 5, review the evaluation report: the specialist enters the report's key facts and PRISM checks them (R-34 to R-36).

PRISM never ranks bidders or makes adverse findings about them: no field here names a bidder, and the only comparison with other
procurements is the number of bids, shown as context. A figure is checked against the World Bank award record where one exists and a
conflict is returned as the two values side by side.
"""
from __future__ import annotations

import json
import statistics
from datetime import date, datetime, timezone
from typing import Callable

from procintel.journey import findings, rulepack, store
from procintel.journey.findings import make

store.register("""CREATE TABLE IF NOT EXISTS eval_record (package_id VARCHAR, body VARCHAR, updated_by VARCHAR, updated_at TIMESTAMP)""")

STEP = 5
TOLERANCE = 0.01
NEVER_RANKS = "PRISM never ranks bidders or makes adverse findings about them; the specialist reads the report."
ORDER = (("evaluationReportDate", "evaluation report"), ("noaDate", "notification of intention to award"), ("awardDate", "contract award"))


def _d(v) -> date | None:
    return date.fromisoformat(v) if v else None


def _differs(c: dict) -> str:
    if c["field"] == "recommendedAmountUsd":
        return f"The recommended amount entered (US${c['entered']:,.0f}) differs from the award record (US${c['record']:,.0f})"
    return f"The contract award date entered ({c['entered']}) differs from the award record ({c['record']})"


def check_evaluation(facts: dict, record: dict | None = None, comparable_bid_counts: list[int] | None = None) -> list[dict]:
    sid, out = "evaluation", []
    given = [(label, _d(facts.get(k))) for k, label in ORDER if facts.get(k)]
    if len(given) < 2:
        out.append(make("R-34", "not_checkable", "Fewer than two of the evaluation report, notification and award dates are entered, so their order cannot be checked.", subject=sid))
    else:
        bad = next(((a, da, b, db) for (a, da), (b, db) in zip(given, given[1:]) if db < da), None)
        if bad:
            a, da, b, db = bad
            out.append(make("R-34", "flag", f"The {b} ({db.isoformat()}) is before the {a} ({da.isoformat()}). In prior review the notification follows the Bank's no-objection "
                            "to the evaluation report.", {a: da.isoformat(), b: db.isoformat()}, "Check the dates against the report.", sid))
        else:
            out.append(make("R-34", "pass", "The evaluation report, notification and award dates are in order.", {l: d.isoformat() for l, d in given}, subject=sid))

    bids = facts.get("bidsReceived")
    if bids is None:
        out.append(make("R-35", "not_checkable", "Context: the number of bids received is not entered.", subject=sid))
    elif not comparable_bid_counts:
        out.append(make("R-35", "not_checkable", f"Context: {bids} bids were received. PRISM holds no bid counts for comparable packages yet, so there is no comparison.",
                        {"bidsReceived": bids}, subject=sid))
    else:
        med = statistics.median(comparable_bid_counts)
        out.append(make("R-35", "pass", f"Context: {bids} bids were received; comparable packages received a median of {med:g} ({len(comparable_bid_counts)} packages). "
                        "This is context, not a finding.", {"bidsReceived": bids, "comparableMedian": med, "n": len(comparable_bid_counts)}, subject=sid))

    entered = facts.get("recommendedAmountUsd")
    rec = record or {}
    conflicts = []
    if entered is not None and rec.get("valueUsd"):
        if abs(entered - rec["valueUsd"]) / rec["valueUsd"] > TOLERANCE:
            conflicts.append({"field": "recommendedAmountUsd", "entered": entered, "record": rec["valueUsd"], "source": "World Bank contract award records"})
    if facts.get("awardDate") and rec.get("awardDate") and facts["awardDate"] != rec["awardDate"]:
        conflicts.append({"field": "awardDate", "entered": facts["awardDate"], "record": rec["awardDate"], "source": "World Bank contract award records"})
    if conflicts:
        out.append(make("R-36", "flag", "; ".join(_differs(c) for c in conflicts) + ".",
                        {"conflict": conflicts[0], "conflicts": conflicts}, "Check which figure is right.", sid))
    elif entered is None or not rec.get("valueUsd"):
        out.append(make("R-36", "not_checkable", "There is no entered amount or no award record amount to compare.", subject=sid))
    else:
        out.append(make("R-36", "pass", "The entered figures agree with the award record.", subject=sid))
    return out


def save(package_id: str, facts: dict, user: str | None) -> dict:
    con = store.connect()
    try:
        con.execute("DELETE FROM eval_record WHERE package_id = ?", [package_id])
        con.execute("INSERT INTO eval_record VALUES (?, ?, ?, ?)", [package_id, json.dumps(facts), user, datetime.now(timezone.utc).replace(tzinfo=None)])
    finally:
        con.close()
    return facts


def get(package_id: str) -> dict | None:
    con = store.connect()
    try:
        row = con.execute("SELECT body FROM eval_record WHERE package_id = ?", [package_id]).fetchone()
    finally:
        con.close()
    return json.loads(row[0]) if row else None


def award_record(package_id: str) -> dict | None:
    """The World Bank award record for the package: its value in US$ and its latest award date; None when there is none or no data yet."""
    try:
        from procintel.monitoring import views
        from procintel.packages import catalog
        base = views.package(package_id)
        pkg = catalog.get_package(package_id, None, 1)
    except Exception:
        return None
    if not pkg:
        return None
    dates = [n["awardDate"] for n in (base or {}).get("notices", []) if n.get("awardDate")]
    return {"valueUsd": pkg.get("valueUsd"), "awardDate": max(dates)[:10] if dates else None}


def run(package_id: str, record_fn: Callable[[str], dict | None] = award_record) -> dict | None:
    facts = get(package_id)
    if facts is None:
        return None
    items = findings.replace("package", package_id, STEP, check_evaluation(facts, record_fn(package_id)))
    return {"rulePackVersion": rulepack.get().version, "findings": items, "notChecked": rulepack.get().not_checked(STEP), "note": NEVER_RANKS}
