"""Step 5, review the evaluation report: the report's key facts, confirmed by the specialist, and the checks on them: dates in order (R-34), bids opened on time (R-41, R-42),
the award inside the bid validity (R-43), and the report against the bidding document of step 4 (R-45), the award record and notice (R-36, R-44) and the package (R-40).

PRISM never ranks bidders or makes adverse findings about them: no field here names a bidder, and the only comparison with other
procurements is the number of bids, shown as context. A figure is checked against the World Bank award record where one exists and a
conflict is returned as the two values side by side.
"""
from __future__ import annotations

import json
import statistics
from datetime import date, datetime, timezone
from typing import Callable

from procintel.journey import bid_counts, calendar, entries, findings, methods, rulepack, store
from procintel.journey.bidding import STEP as BIDDING_STEP, reference_check
from procintel.journey.findings import make

store.register("""CREATE TABLE IF NOT EXISTS eval_record (package_id VARCHAR, body VARCHAR, updated_by VARCHAR, updated_at TIMESTAMP)""")

STEP = 5
TOLERANCE = 0.01
NEVER_RANKS = "PRISM never ranks bidders or makes adverse findings about them; the specialist reads the report."
SECOND_ENVELOPE_DAYS = 10
ORDER = (("evaluationReportDate", "evaluation report"), ("noaDate", "notification of intention to award"), ("awardDate", "contract award"))


def _d(v) -> date | None:
    return date.fromisoformat(v) if v else None


def _differs(c: dict) -> str:
    if c["field"] == "recommendedAmountUsd":
        return f"The recommended amount entered (US${c['entered']:,.0f}) differs from the award record (US${c['record']:,.0f})"
    if c["field"] == "recommendedAmount":
        return f"The recommended amount entered ({c['entered']}) differs from the award notice ({c['record']})"
    return f"The contract award date entered ({c['entered']}) differs from the award record ({c['record']})"


def _openings(facts: dict) -> list[dict]:
    """R-41 (Regulations 5.40): opened at the deadline or promptly after. R-42 (5.41): the second envelope at least ten Business Days after the technical results are given."""
    out, sid = [], "evaluation"
    deadline, opened, results, financial = (_d(facts.get(k)) for k in ("submissionDate", "openingDate", "technicalResultsDate", "financialOpeningDate"))
    if deadline and opened:
        values, late = {"deadline": deadline.isoformat(), "opened": opened.isoformat()}, (opened - deadline).days
        if late == 0:
            out.append(make("R-41", "pass", "The bids were opened on the day of the submission deadline.", values, subject=sid))
        else:
            when = f"{late} day{'s' if late != 1 else ''} after" if late > 0 else "before"
            out.append(make("R-41", "flag", f"The bids were opened on {opened.isoformat()}, {when} the submission deadline ({deadline.isoformat()}). They are opened at the deadline or "
                            "promptly after it.", values, "Check the dates, or record why the opening was not at the deadline.", sid))
    if financial and (results or opened):
        holidays = frozenset(date.fromisoformat(h) for h in facts.get("holidays", []))
        days = calendar.business_days_between(results or opened, financial, holidays, calendar.week(facts.get("weekend")))
        values = {"from": (results or opened).isoformat(), "financialOpening": financial.isoformat(), "businessDays": days, "minimum": SECOND_ENVELOPE_DAYS}
        since = "the technical results were given to the bidders" if results else "the technical envelopes were opened, and the technical results came later still"
        if days < SECOND_ENVELOPE_DAYS:
            out.append(make("R-42", "flag", f"The financial envelopes were opened {days} Business Days after {since}. At least {SECOND_ENVELOPE_DAYS} are needed after the results are given, "
                            "unless there was a Best and Final Offer, negotiations or a Competitive Dialogue.", values, "Check the dates, or record why the wait did not apply.", sid))
        elif results:
            out.append(make("R-42", "pass", f"The financial envelopes were opened {days} Business Days after the technical results were given (minimum {SECOND_ENVELOPE_DAYS}).", values, subject=sid))
        else:
            out.append(make("R-42", "not_checkable", "The date the technical results were given to the bidders is not entered, so the ten Business Days before the financial opening "
                            "cannot be checked.", values, subject=sid))
    return out


def _validity(facts: dict) -> dict | None:
    until, last = _d(facts.get("bidValidUntil")), next(((label, _d(facts[k])) for k, label in reversed(ORDER) if facts.get(k)), None)
    if not (until and last):
        return None
    label, day = last
    values = {"validUntil": until.isoformat(), label: day.isoformat()}
    if day > until:
        return make("R-43", "flag", f"The {label} ({day.isoformat()}) is after the bids stopped being valid ({until.isoformat()}). The validity period has to cover the evaluation, the approvals "
                    "and the award.", values, "Check whether the bidders agreed to an extension.", "evaluation")
    return make("R-43", "pass", f"The {label} is inside the bid validity, which runs to {until.isoformat()}.", values, subject="evaluation")


def _against_bidding(facts: dict, doc: dict) -> dict | None:
    compared = [(label, a, b) for label, a, b in (("submission deadline", facts.get("submissionDate"), doc.get("submissionDate")),
                                                  ("method", methods.code(facts.get("method")), methods.code(doc.get("method")))) if a and b]
    if not compared:
        return None
    differ = [f"{label}: the report says {a}, the bidding document says {b}" for label, a, b in compared if a != b]
    values = {"report": {c[0]: c[1] for c in compared}, "biddingDocument": {c[0]: c[2] for c in compared}}
    if differ:
        text = "; ".join(differ)
        return make("R-45", "flag", text[0].upper() + text[1:] + ".", values, "Check for an amendment to the bidding document.", "evaluation")
    return make("R-45", "pass", f"The report matches the bidding document on {' and '.join(c[0] for c in compared)}.", values, subject="evaluation")


def check_evaluation(facts: dict, record: dict | None = None, comparable_bid_counts: list[int] | None = None, notice_bids: int | None = None, bidding: dict | None = None,
                     reference: str | None = None) -> list[dict]:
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
        out.append(make("R-35", "not_checkable", f"Context: {bids} bids were received. PRISM holds no bid counts for comparable packages (their award notices do not list the bidders), so there is no comparison.",
                        {"bidsReceived": bids}, subject=sid))
    else:
        med = statistics.median(comparable_bid_counts)
        out.append(make("R-35", "pass", f"Context: {bids} bids were received; comparable packages received a median of {med:g} ({len(comparable_bid_counts)} packages). "
                        "This is context, not a finding.", {"bidsReceived": bids, "comparableMedian": med, "n": len(comparable_bid_counts)}, subject=sid))

    if bids is not None and notice_bids:
        same = bids == notice_bids
        out.append(make("R-44", "pass" if same else "flag", f"The report and the World Bank award notice both give {bids} bids." if same else
                        f"The report gives {bids} bids received; the World Bank award notice lists {notice_bids}.", {"report": bids, "notice": notice_bids},
                        "" if same else "Check whether a bid was withdrawn, late or left out.", sid))
    out += _openings(facts)
    out += [f for f in (_validity(facts), _against_bidding(facts, bidding or {})) if f]
    if facts.get("reference") and reference:
        out.append(reference_check(facts["reference"], reference, "evaluation"))

    entered = facts.get("recommendedAmountUsd")
    rec = record or {}
    conflicts = []
    if entered is not None and rec.get("valueUsd"):
        if abs(entered - rec["valueUsd"]) / rec["valueUsd"] > TOLERANCE:
            conflicts.append({"field": "recommendedAmountUsd", "entered": entered, "record": rec["valueUsd"], "source": "World Bank contract award records"})
    local, currency = facts.get("recommendedAmount"), facts.get("recommendedCurrency")
    comparable = bool(local and rec.get("amount") and currency == rec.get("currency"))
    if comparable and not conflicts and abs(local - rec["amount"]) / rec["amount"] > TOLERANCE:
        conflicts.append({"field": "recommendedAmount", "entered": f"{currency} {local:,.0f}", "record": f"{currency} {rec['amount']:,.0f}", "source": "World Bank contract award notice"})
    if facts.get("awardDate") and rec.get("awardDate") and facts["awardDate"] != rec["awardDate"]:
        conflicts.append({"field": "awardDate", "entered": facts["awardDate"], "record": rec["awardDate"], "source": "World Bank contract award records"})
    if conflicts:
        out.append(make("R-36", "flag", "; ".join(_differs(c) for c in conflicts) + ".",
                        {"conflict": conflicts[0], "conflicts": conflicts}, "Check which figure is right.", sid))
    elif not comparable and (entered is None or not rec.get("valueUsd")):
        text = "There is no entered amount or no award record amount to compare."
        if local and currency and rec.get("currency") and currency != rec["currency"]:
            text = f"The amount entered is in {currency} and the award notice is in {rec['currency']}, so they are not compared."
        out.append(make("R-36", "not_checkable", text, subject=sid))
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
    return {"valueUsd": pkg.get("valueUsd"), "awardDate": max(dates)[:10] if dates else None} | _signed_price(package_id)


def _signed_price(package_id: str) -> dict:
    """The contract price in its own currency, when the package has one award notice; {} otherwise."""
    from procintel.core import db
    try:
        con = db.connect(read_only=True)
        try:
            rows = set(con.execute("SELECT price_currency, price_amount FROM notice_m WHERE package_id = ? AND notice_type = 'Contract Award' AND price_amount > 0", [package_id]).fetchall())
        finally:
            con.close()
    except Exception:
        return {}
    return {"currency": (only := next(iter(rows)))[0], "amount": float(only[1])} if len(rows) == 1 else {}


def run(package_id: str, record_fn: Callable[[str], dict | None] = award_record, comparables_fn: Callable[[str], list[dict] | None] = lambda _: None) -> dict | None:
    facts = get(package_id)
    if facts is None:
        return None
    try:
        similar = [c["packageId"] for c in comparables_fn(package_id) or []]
    except Exception:   # no data yet: the other checks still run
        similar = []
    counts = bid_counts.of([package_id, *similar])
    found = check_evaluation(facts, record_fn(package_id), [counts[p] for p in similar if p in counts and p != package_id], counts.get(package_id),
                             entries.get(package_id, BIDDING_STEP), package_id.partition("/")[2] or None)
    items = findings.replace("package", package_id, STEP, found)
    return {"rulePackVersion": rulepack.get().version, "findings": items, "notChecked": rulepack.get().not_checked(STEP), "note": NEVER_RANKS}
