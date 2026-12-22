"""Step 4, prior review of bidding documents: the checks that need only dates and a few facts (R-30; R-11 and R-22 as they apply to the bidding document).

Clause-level comparison with the Standard Procurement Document is not done here; the response lists it under notChecked.
"""
from __future__ import annotations

from datetime import date

from procintel.journey import calendar, findings, methods, rulepack
from procintel.journey.findings import make

STEP = 4
MIN_BUSINESS_DAYS = 30


def _d(v) -> date | None:
    return date.fromisoformat(v) if v else None


def check_bidding(entry: dict) -> list[dict]:
    out: list[dict] = []
    holidays = frozenset(date.fromisoformat(h) for h in entry.get("holidays", []))
    start, end = _d(entry.get("noticeDate")), _d(entry.get("submissionDate"))
    sid = "bidding"
    if not entry.get("competition"):
        out.append(make("R-30", "not_checkable", "The competition type is not entered, so it is unknown whether the 30-Business-Day minimum for open international competition applies.", subject=sid))
    elif entry.get("competition") != "international":
        out.append(make("R-30", "pass", "The 30-Business-Day minimum applies to open international competition; it does not apply to this competition type.", subject=sid))
    elif not (start and end):
        missing = "notice date" if not start else "submission date"
        out.append(make("R-30", "not_checkable", f"The {missing} is not entered, so the bidding period cannot be checked.", subject=sid))
    else:
        days = calendar.business_days_between(start, end, holidays)
        vals = {"businessDays": days, "minimum": MIN_BUSINESS_DAYS}
        if days >= MIN_BUSINESS_DAYS:
            out.append(make("R-30", "pass", f"The bidding period is {days} Business Days (minimum {MIN_BUSINESS_DAYS}).", vals, subject=sid))
        elif entry.get("agreedShorterWithBank"):
            out.append(make("R-30", "pass", f"The bidding period is {days} Business Days, shorter than {MIN_BUSINESS_DAYS}, agreed with the Bank.", vals, subject=sid))
        else:
            out.append(make("R-30", "flag", f"The bidding period is {days} Business Days. Open international competition needs at least {MIN_BUSINESS_DAYS} unless otherwise "
                            "agreed with the Bank.", vals, "Extend the bidding period or record the Bank's agreement.", sid))
    if entry.get("ratedCriteria") and entry.get("envelopes"):
        if entry["envelopes"] == "single":
            out.append(make("R-11", "flag", "Rated Criteria are used with a single envelope. A one-envelope process is not appropriate with Rated Criteria; they are evaluated in two.",
                            {"envelopes": "single"}, "Use two envelopes.", sid))
        else:
            out.append(make("R-11", "pass", "Rated Criteria are evaluated in two envelopes.", {"envelopes": entry["envelopes"]}, subject=sid))
    if entry.get("method") and entry.get("planMethod"):
        a, b = methods.code(entry["method"]), methods.code(entry["planMethod"])
        out.append(make("R-22", "pass" if a == b else "flag", "The method matches the plan." if a == b else f"The bidding document uses {a}; the plan says {b}.",
                        {"bidding": a, "plan": b}, "" if a == b else "Change the document or the plan.", sid))
    return out


def run(package_id: str, entry: dict) -> dict:
    items = findings.replace("package", package_id, STEP, check_bidding(entry))
    return {"rulePackVersion": rulepack.get().version, "findings": items, "notChecked": rulepack.get().not_checked(STEP)}
