"""Step 6, award, standstill and complaints: the dates the Regulations fix after the Notification of Intention to Award (R-31 to R-33).

    standstill        10 Business Days after the notification is transmitted; no contract award before or during it (5.78, 5.79). None for a single bid in
                      an open process, direct selection, a call-off under a framework agreement or an emergency (5.80).
    debrief request   3 Business Days after the notification (5.81); the debrief within 5 (5.82). A debrief the Borrower delays extends the standstill to
                      5 Business Days after it; a request after the 3 days does not (5.82, 5.84).
    Contract Award Notice  within 10 Business Days of notifying the successful bidder (5.93).

Business Days are the Borrower's working days without its public holidays: Monday to Friday and the holidays the caller gives.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone

from procintel.journey import calendar, findings, rulepack, store
from procintel.journey.findings import make

store.register("""CREATE TABLE IF NOT EXISTS award_record (package_id VARCHAR, body VARCHAR, updated_by VARCHAR, updated_at TIMESTAMP)""")

STEP = 6
NO_STANDSTILL = {"single_bid": "only one Bid or Proposal was submitted in an open competitive process", "direct_selection": "direct selection",
                 "framework_call_off": "a call-off among firms holding framework agreements", "emergency": "an emergency situation recognized by the Bank"}


def timeline(notification_date: date, holidays: frozenset[date] = frozenset(), delayed_debriefs: list[date] | None = None,
             no_standstill_reason: str | None = None, award_notified: date | None = None, debrief_requested: date | None = None,
             contract_award_date: date | None = None, can_published: date | None = None, open_complaints: int = 0) -> dict:
    if no_standstill_reason is not None and no_standstill_reason not in NO_STANDSTILL:
        raise ValueError(f"no_standstill_reason must be one of {', '.join(NO_STANDSTILL)}")
    add = lambda start, n: calendar.add_business_days(start, n, holidays)
    request_deadline = add(notification_date, 3)
    debrief_due = add(debrief_requested or request_deadline, 5)
    late_request = bool(debrief_requested and debrief_requested > request_deadline)
    # only a debrief the Borrower delayed for a request made in time extends the standstill (5.82); a late request never does (5.84)
    delayed = [] if late_request else sorted(d for d in (delayed_debriefs or []) if debrief_requested is None or d > add(debrief_requested, 5))
    late_due = add(can_published, 15) if late_request and can_published else None
    standstill_end = None if no_standstill_reason else add(notification_date, 10)
    if standstill_end and delayed:
        standstill_end = max(standstill_end, add(delayed[-1], 5))
    can_due = add(award_notified, 10) if award_notified else None
    out: list[dict] = []

    if open_complaints:
        out.append(make("R-31", "flag", f"{open_complaints} complaint{'s are' if open_complaints != 1 else ' is'} open. The Borrower shall not proceed with the contract award until it is addressed (5.91), and for a "
                        "contract subject to prior review needs the Bank's confirmation that it was resolved satisfactorily (5.92).", {"openComplaints": open_complaints},
                        "Resolve the complaint before awarding.", "award"))
    elif no_standstill_reason:
        out.append(make("R-31", "pass", f"No standstill period applies: {NO_STANDSTILL[no_standstill_reason]} (5.80).", {"reason": no_standstill_reason}, subject="award"))
    elif contract_award_date and contract_award_date <= standstill_end:
        out.append(make("R-31", "flag", f"The contract award on {contract_award_date.isoformat()} is before or during the standstill period, which ends on "
                        f"{standstill_end.isoformat()}. The contract shall not be awarded before or during it.", {"standstillEnd": standstill_end.isoformat()},
                        "Award on the next Business Day after the standstill ends, or resolve the complaint first.", "award"))
    else:
        out.append(make("R-31", "pass", f"The standstill period ends on {standstill_end.isoformat()} (10 Business Days after {notification_date.isoformat()}"
                        + (", extended by a delayed debrief" if delayed else "") + "). A complaint stops the award until it is resolved.",
                        {"standstillEnd": standstill_end.isoformat()}, subject="award"))
    note = ""
    if late_request:
        note = (" The request came after the 3-Business-Day deadline, so it does not extend the standstill (5.84); the debrief is due as soon as practicable and normally within 15 Business Days "
                "of the Contract Award Notice" + (f", that is by {late_due.isoformat()}." if late_due else ", whose publication date is not entered."))
    elif delayed_debriefs and debrief_requested is None:
        note = " A delayed debrief extends the standstill; this assumes the request was made within 3 Business Days (5.81)."
    out.append(make("R-32", "pass", f"Debriefing requests are due by {request_deadline.isoformat()} (3 Business Days) and the debrief is due by {debrief_due.isoformat()} "
                    "(5 Business Days after the request). A late request does not extend the standstill." + note,
                    {"requestDeadline": request_deadline.isoformat(), "debriefDue": debrief_due.isoformat()}, subject="award"))
    if not can_due:
        out.append(make("R-33", "not_checkable", "The date the successful bidder was notified is not entered, so the Contract Award Notice deadline cannot be calculated.", subject="award"))
    elif can_published and can_published > can_due:
        out.append(make("R-33", "flag", f"The Contract Award Notice was published on {can_published.isoformat()}, after its deadline of {can_due.isoformat()}.",
                        {"due": can_due.isoformat()}, "Publish the notice and send it to the Bank in STEP.", "award"))
    else:
        out.append(make("R-33", "pass", f"The Contract Award Notice is due by {can_due.isoformat()} (10 Business Days after notifying the successful bidder).",
                        {"due": can_due.isoformat()}, subject="award"))
    return {"standstillEnd": standstill_end, "debriefRequestDeadline": request_deadline, "debriefDue": debrief_due, "contractAwardNoticeDue": can_due, "lateDebriefDue": late_due,
            "findings": out}


def _d(v) -> date | None:
    return date.fromisoformat(v) if v else None


def compute(record: dict) -> dict:
    t = timeline(date.fromisoformat(record["notificationDate"]), frozenset(date.fromisoformat(h) for h in record.get("holidays", [])),
                 [date.fromisoformat(x) for x in record.get("delayedDebriefs", [])], record.get("noStandstillReason"), _d(record.get("awardNotifiedDate")),
                 _d(record.get("debriefRequested")), _d(record.get("contractAwardDate")), _d(record.get("canPublishedDate")),
                 sum(1 for c in record.get("complaints", []) if c.get("status") == "open"))
    n = len(record.get("holidays", []))
    t["businessDays"] = "Business Days: Monday to Friday, " + (f"without the {n} public holiday{'s' if n != 1 else ''} you entered." if n else "with no public holidays entered.")
    return {k: (v.isoformat() if isinstance(v, date) else v) for k, v in t.items()}


def _possible(record: dict, today: date) -> None:
    """Refuses dates that cannot be: an event entered as done on a day still to come, or a winner told before the Notification of Intention to Award."""
    done = {"notificationDate": "Notification of Intention to Award", "awardNotifiedDate": "Successful bidder notified", "debriefRequested": "Debrief requested",
            "canPublishedDate": "Contract Award Notice"}   # the contract award date may be a planned one
    wrong = [f"{name} ({record[key]}) is in the future" for key, name in done.items() if record.get(key) and date.fromisoformat(record[key]) > today]
    told, sent = _d(record.get("awardNotifiedDate")), _d(record.get("notificationDate"))
    if told and sent and told < sent:
        wrong.append(f"the successful bidder was notified ({told.isoformat()}) before the Notification of Intention to Award ({sent.isoformat()})")
    if wrong:
        raise ValueError(f"Check the dates: {'; '.join(wrong)}.")


def save(package_id: str, record: dict, user: str | None) -> dict:
    t = compute(record)
    _possible(record, date.today())
    con = store.connect()
    try:
        con.execute("DELETE FROM award_record WHERE package_id = ?", [package_id])
        con.execute("INSERT INTO award_record VALUES (?, ?, ?, ?)", [package_id, json.dumps(record), user, datetime.now(timezone.utc).replace(tzinfo=None)])
    finally:
        con.close()
    t["findings"] = findings.replace("package", package_id, STEP, t["findings"])
    t["notChecked"] = rulepack.get().not_checked(STEP)
    return {"record": record, "timeline": t}


def get(package_id: str) -> dict | None:
    con = store.connect()
    try:
        row = con.execute("SELECT body FROM award_record WHERE package_id = ?", [package_id]).fetchone()
    finally:
        con.close()
    if not row:
        return None
    record = json.loads(row[0])
    t = compute(record)
    t["findings"] = findings.for_scope("package", package_id, STEP)
    t["notChecked"] = rulepack.get().not_checked(STEP)
    return {"record": record, "timeline": t}
