"""The stages of one package, each with planned days, actual days (stages that are over) and predicted days (stages that are not).

    preparation_to_tender  draft documents -> tender notice            planned and actual from the plan
    tender_to_award        tender notice -> award                      planned to the plan's evaluation report and recommendation for award;
                                                                       actual from the notices; predicted by the forecast
    award_to_signing       evaluation report -> contract signing       planned from the plan; actual from the contracts; predicted from comparable packages
    tender_to_signing      tender notice -> contract signing           the span the plan dates as one; planned against actual or predicted
    signing_to_completion  contract signing -> contract completion     planned and actual from the plan; predicted from the stated or typical duration

The planned and actual dates come from the table of the project's latest public procurement plan (procintel.packages.plan_table: every
milestone has a Planned and an Actual column, read by position). When the PDF table cannot be read, a model reads the planned notice, signing and
completion dates from the plan's text (procintel.plancheck.extract) and there are no actual dates from the plan. A package whose contract has
ended gets no predictions. Days that cannot be known are null, with the reason in `note`. The parsed plan is kept in the process for
PROCINTEL_PUBLISHED_DOCS_SECONDS.
"""
from __future__ import annotations

import threading
import time
from datetime import date, timedelta

from dateutil import parser as dateparser

from procintel.core import db, llm
from procintel.monitoring import views
from procintel.packages import plan_table
from procintel.packages.plan_source import Plan, PlanUnavailable, latest_plan
from procintel.plancheck import extract, locate
from procintel.plancheck import text as T
from procintel.prediction import stages as stage_stats
from procintel.projects import published

_lock = threading.Lock()
_planned: dict[tuple[str, str], tuple[float, dict]] = {}
MAX_ENTRIES = 512
LABELS = {"preparation_to_tender": "Draft documents to tender notice", "tender_to_award": "Tender notice to award",
          "award_to_signing": "Award to contract signing", "tender_to_signing": "Tender notice to contract signing",
          "signing_to_completion": "Contract signing to completion"}


def _day(v) -> date | None:
    if isinstance(v, date):
        return v
    if not v:
        return None
    try:
        return date.fromisoformat(str(v)[:10])
    except ValueError:
        try:
            return dateparser.parse(str(v), dayfirst=True).date()
        except (ValueError, OverflowError):
            return None


def _signed(zero: date | None, d: date | None) -> int | None:
    """Days from `zero` to `d`; negative before it."""
    return (d - zero).days if zero and d else None


def _gap(a: date | None, b: date | None) -> int | None:
    return (b - a).days if a and b and b >= a else None


def planned_dates(package_id: str, description: str | None, plan: Plan, complete=llm.complete) -> dict:
    """{"milestones": {key: {"planned": date|None, "actual": date|None}}, "locatedBy": ..., "note": ...} for the package's row of the plan; cached."""
    key, now = (package_id, plan.doc_id), time.monotonic()
    with _lock:
        hit = _planned.get(key)
        if hit and hit[0] > now:
            return hit[1]
    row = plan_table.package_row(plan.doc_id, plan.url, locate.activity_ref(package_id)) if plan.url.lower().split("#")[0].endswith(".pdf") else None
    if row:
        out = {"milestones": row["milestones"], "locatedBy": "plan table", "note": None}
    else:
        out = _from_text(package_id, description, plan, complete)
    if out["note"] is None and not any(m["planned"] or m["actual"] for m in out["milestones"].values()):
        out["note"] = "The plan row was found but shows none of the dates."
    seconds = published.ttl()
    if seconds > 0 and out["note"] is None:
        with _lock:
            _planned[key] = (now + seconds, out)
            while len(_planned) > MAX_ENTRIES:
                _planned.pop(next(iter(_planned)))
    return out


def _from_text(package_id: str, description: str | None, plan: Plan, complete) -> dict:
    """The planned notice, signing and completion dates from the plan's text, read by the model; used when the PDF table cannot be read."""
    ex = locate.locate(plan.text, package_id, description)
    if ex.located_by is None:
        return {"milestones": {}, "locatedBy": None, "note": "The latest public procurement plan has no row for this package."}
    try:
        got = extract.extract(ex.text, T.norm(plan.text), locate.activity_ref(package_id), description, complete)
    except Exception as e:   # noqa: BLE001
        return {"milestones": {}, "locatedBy": ex.located_by, "note": f"The plan row could not be read ({str(e)[:100]})."}
    f = got["fields"]
    ms = {k: {"planned": _day(f[name]["value"]), "actual": None} for k, name in (("notice", "noticeDate"), ("signing", "contractSignatureDate"),
                                                                                ("completion", "contractCompletionDate"))}
    return {"milestones": ms, "locatedBy": ex.located_by, "note": "The plan's table could not be read, so only planned dates are given (read from its text)."}


def clear() -> None:
    with _lock:
        _planned.clear()
    plan_table.clear()


def _facts(package_id: str) -> dict:
    """Signing date and stated contract duration of the package, from the data."""
    con = db.connect(read_only=True)
    try:
        has = con.execute("SELECT 1 FROM information_schema.tables WHERE table_name = 'contract_award'").fetchone()
        sign = con.execute("""SELECT min(a.signing_date) FROM contract_award a JOIN package k ON k.project_id = a.project_id
                              WHERE k.package_id = ? AND upper(regexp_replace(a.contract_ref, '\\s', '', 'g')) =
                              upper(regexp_replace(split_part(k.package_id, '/', 2), '\\s', '', 'g'))""", [package_id]).fetchone()[0] if has else None
        dur = con.execute("SELECT contract_duration_days FROM package WHERE package_id = ?", [package_id]).fetchone()
    finally:
        con.close()
    return {"signing": _day(sign), "durationDays": int(dur[0]) if dur and dur[0] else None}


def _row(key: str, status: str, *, planned=None, actual=None, predicted=None, note=None, start=None, end=None) -> dict:
    return {"key": key, "label": LABELS[key], "status": status, "plannedDays": planned, "actualDays": actual, "predictedDays": predicted,
            "start": start.isoformat() if start else None, "end": end.isoformat() if end else None, "note": note}


def package_timeline(package_id: str, state, *, planned: bool = True, plan=latest_plan, complete=llm.complete, today: date | None = None) -> dict | None:
    """None for an unknown package. The plan is only read when `planned` is true; with no plan the planned and plan-actual days are null, with the reason."""
    base = views.package(package_id)
    if base is None:
        return None
    today = today or date.today()
    tender, award, end = _day(base["tenderStart"]), _day(base["awardDate"]), _day(base["contractEnd"])
    facts = _facts(package_id)
    caveats, plan_info, ms = [], None, {}
    plan_note = "Planned days were not requested." if not planned else None
    if planned:
        try:
            found = plan(base["projectId"])
            if complete is llm.complete and not llm.available() and not found.url.lower().split("#")[0].endswith(".pdf"):
                raise PlanUnavailable("no language model is configured, so the procurement plan could not be read")
            got = planned_dates(package_id, base["description"], found, complete)
            ms, plan_note = got["milestones"], got["note"]
            plan_info = {"docId": found.doc_id, "date": found.date, "url": found.url, "locatedBy": got["locatedBy"]}
        except PlanUnavailable as e:
            plan_note = str(e)

    def pd(key): return (ms.get(key) or {}).get("planned")
    def ad(key): return (ms.get(key) or {}).get("actual")
    a_tender, a_sign, a_end = tender or ad("notice"), facts["signing"] or ad("signing"), ad("completion")
    ended = (end is not None and end <= today) or a_end is not None
    typical = {s["key"]: s["median"] for s in stage_stats.for_package(state.stage_stats, base["procGroup"], base["methodCode"] or "")}
    fc = base.get("forecast") or {}
    f_award = _day((fc.get("award") or {}).get("date"))

    parked = base["status"] in ("stale", "replaced")        # no notice for a long time, or taken over by another package: no forecast is made for it

    def pred(days):                       # a stage that is over, or a package that is no longer under way, gets no prediction
        return None if ended or parked or days is None else int(days + 0.5)

    rows = [_row("preparation_to_tender", "completed" if a_tender else "pending", planned=_gap(pd("draft_documents"), pd("notice")),
                 actual=_gap(ad("draft_documents"), a_tender) if a_tender else None, start=ad("draft_documents") or pd("draft_documents"), end=a_tender or pd("notice"),
                 note=None if pd("draft_documents") else "The plan gives no date for drafting the documents, so there are no planned days for this part.")]
    no_award = "The plan dates the stage up to the evaluation report and recommendation for award; it has no award date."
    if award:
        rows.append(_row("tender_to_award", "completed", planned=_gap(pd("notice"), pd("evaluation")), actual=_gap(a_tender, award), start=a_tender, end=award, note=no_award))
    else:
        t2a = _gap(a_tender, f_award)
        rows.append(_row("tender_to_award", "in_progress" if a_tender else "pending", planned=_gap(pd("notice"), pd("evaluation")),
                         predicted=pred(t2a if t2a is not None else typical.get("bidding")), start=a_tender, end=f_award, note=no_award))
    a2s_typ = typical.get("signing")
    if a_sign and award:
        rows.append(_row("award_to_signing", "completed", planned=_gap(pd("evaluation"), pd("signing")), actual=_gap(award, a_sign), start=award, end=a_sign))
    else:
        rows.append(_row("award_to_signing", "in_progress" if award else "pending", planned=_gap(pd("evaluation"), pd("signing")), predicted=pred(a2s_typ), start=award,
                         note=None if a2s_typ is not None else "Too few comparable packages have a signing date to predict this part."))
    t2s_pred = None
    if not a_sign:
        t2a = rows[1]["predictedDays"] if not award else _gap(a_tender, award)
        a2s = rows[2]["predictedDays"]
        t2s_pred = pred(t2a + (a2s if a2s is not None else (a2s_typ or 0))) if t2a is not None else None
    rows.append(_row("tender_to_signing", "completed" if a_sign else ("in_progress" if a_tender else "pending"), planned=_gap(pd("notice"), pd("signing")),
                     actual=_gap(a_tender, a_sign) if a_sign else None, predicted=t2s_pred, start=a_tender or pd("notice"), end=a_sign or pd("signing")))
    dur = facts["durationDays"] if facts["durationDays"] is not None else typical.get("contract")
    s2c_note = None
    if ended and a_end is None:
        s2c_note = "The plan shows no actual completion date, so a finished contract shows planned days only."
    elif not ended:
        s2c_note = "Predicted days are the contract's stated duration when known, else the typical duration of comparable contracts."
    rows.append(_row("signing_to_completion", "completed" if ended else ("in_progress" if a_sign or award else "pending"), planned=_gap(pd("signing"), pd("completion")),
                     actual=_gap(a_sign, a_end) if ended else None, predicted=pred(dur), start=a_sign or award, end=a_end or end or pd("completion"), note=s2c_note))
    # predicted dates of the milestones that are not done yet: the award forecast, then the typical signing time, then the contract's duration
    award_d = award or f_award
    sign_d = a_sign or (award_d + timedelta(days=int(a2s_typ + 0.5)) if award_d and a2s_typ is not None else None)
    done_d = sign_d + timedelta(days=int(dur + 0.5)) if sign_d and dur is not None else None
    guess = {"evaluation": award_d, "signing": sign_d, "completion": done_d}
    zero_planned, zero_actual = pd("notice"), a_tender
    zero_pred = a_tender or pd("notice")
    milestones = []
    for k in plan_table.LABELS:
        planned_d, actual_d = pd(k), (a_tender if k == "notice" else None) or ad(k) or (award if k == "evaluation" else None) or (a_sign if k == "signing" else None)
        predicted_d = None if ended or parked or actual_d else guess.get(k)
        if not (planned_d or actual_d or predicted_d):
            continue
        milestones.append({"key": k, "label": plan_table.LABELS[k], "plannedDate": planned_d.isoformat() if planned_d else None,
                           "actualDate": actual_d.isoformat() if actual_d else None, "predictedDate": predicted_d.isoformat() if predicted_d else None,
                           "plannedDays": _signed(zero_planned, planned_d), "actualDays": _signed(zero_actual, actual_d), "predictedDays": _signed(zero_pred, predicted_d)})
    if plan_note:
        caveats.append(plan_note)
    if parked and not ended:
        caveats.append(f"The package is {base['status']}, so there are no predictions for it.")
    if ended:
        caveats.append("The contract has ended, so there are no predictions: planned and actual days only.")
    return {"packageId": package_id, "projectId": base["projectId"], "asOf": today.isoformat(), "contractEnded": ended, "status": base["status"], "plan": plan_info,
            "stages": rows, "milestones": milestones, "caveats": caveats}
