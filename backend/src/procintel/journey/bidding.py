"""Step 4, prior review of bidding documents: the bidding period (R-30), Rated Criteria (R-11, R-14), the document against the saved plan row (R-22, R-24, R-40) and against the
PPSD contract the package carries out (R-37), and what only the whole document shows: two deadlines (R-38) and template blanks (R-39).

Clause-level comparison with the Standard Procurement Document is not done here; the response lists it under notChecked.
"""
from __future__ import annotations

import re
from datetime import date

from procintel.journey import calendar, entries, findings, methods, plan_rules, ppsd, ppsd_rules, rulepack, step_state
from procintel.journey.findings import make

STEP = 4
MIN_BUSINESS_DAYS = 30


def _d(v) -> date | None:
    return date.fromisoformat(v) if v else None


def _rated(entry: dict, contract: dict) -> dict | None:
    """R-11: Rated Criteria go with two envelopes, and international competition needs them unless the goods are excluded."""
    rated, envelopes, sid = entry.get("ratedCriteria"), entry.get("envelopes"), "bidding"
    if rated and envelopes == "single":
        return make("R-11", "flag", "Rated Criteria are used with a single envelope. A one-envelope process is not appropriate with Rated Criteria; they are evaluated in two.",
                    {"envelopes": "single"}, "Use two envelopes.", sid)
    if rated and envelopes:
        return make("R-11", "pass", "Rated Criteria are evaluated in two envelopes.", {"envelopes": envelopes}, subject=sid)
    if rated or entry.get("competition") != "international":
        return None
    if contract.get("exemption"):
        return make("R-11", "pass", f"Rated Criteria do not apply: {contract['exemption']} procurement is excluded.", {"exemption": contract["exemption"]}, subject=sid)
    if rated is None:
        return make("R-11", "not_checkable", "It is not entered whether the document uses Rated Criteria, which international competition needs.", subject=sid)
    source = rulepack.get().rule("R-11")["source"]
    if (entry.get("noticeDate") or "9999") < source["effective"]:
        return make("R-11", "not_checkable", f"The document has no Rated Criteria. It was issued before the {source['edition']} of the Regulations, the only edition checked here; "
                    "see which edition the legal agreement names.", {"noticeDate": entry["noticeDate"]}, subject=sid)
    return make("R-11", "flag", "International competition under Bank standard documents uses Rated Criteria; this document has none.", {"ratedCriteria": False},
                "Add Rated Criteria and use two envelopes, or record why they do not apply.", sid)


def _weighting(entry: dict, contract: dict, risk: str | None) -> dict:
    weight, cost, sid = entry["ratedCriteriaWeightPercent"], contract.get("estimatedCostUsd"), "bidding"
    if risk is None or cost is None:
        return make("R-14", "not_checkable", "The PPSD's risk rating and estimated cost for this contract are needed to check the Rated Criteria weighting.", subject=sid)
    low, high = ppsd_rules.WEIGHTINGS[(risk in ("substantial", "high"), cost >= ppsd_rules.HIGH_VALUE_USD)]
    ok = low <= weight <= high
    return make("R-14", "pass" if ok else "flag", f"The document's weighting {weight:g}% is {'inside' if ok else 'outside'} the permitted {low}% to {high}% for {risk} risk and "
                f"{'high' if cost >= ppsd_rules.HIGH_VALUE_USD else 'low'} value.", {"weightPercent": weight, "rangePercent": [low, high]},
                "" if ok else "Change the weighting or record why the Bank agreed otherwise.", sid)


def _against_ppsd(entry: dict, contract: dict) -> dict | None:
    """R-37: the envelopes and the weighting the PPSD decided, against the document's."""
    compared = [(label, entry[field], contract[field], unit) for field, label, unit in (("envelopes", "envelopes", ""), ("ratedCriteriaWeightPercent", "Rated Criteria weighting", "%"))
                if entry.get(field) is not None and contract.get(field) is not None]
    if not compared:
        return None

    def shown(v, unit):
        return f"{v:g}{unit}" if isinstance(v, (int, float)) else f"{v}{unit}"
    differ = [f"{label}: the document says {shown(a, unit)}, the PPSD says {shown(b, unit)}" for label, a, b, unit in compared if a != b]
    values = {"document": {c[0]: c[1] for c in compared}, "ppsd": {c[0]: c[2] for c in compared}}
    if differ:
        return make("R-37", "flag", (text := "; ".join(differ))[0].upper() + text[1:] + ".", values, "Change the document or update the PPSD.", "bidding")
    return make("R-37", "pass", f"The document matches the PPSD on {' and '.join(c[0] for c in compared)}.", values, subject="bidding")


_STEP_REFERENCE = re.compile(r"\b([A-Z]{2})-[A-Z0-9.&_-]+?-(\d{4,7})-(?:GO|CW|CS|NC)\b", re.IGNORECASE)


def reference_check(written: str, reference: str, subject: str = "bidding") -> dict:
    """R-40. STEP numbers its activities (KE-ICTA-466783-GO-RFB); a borrower's own numbering says nothing about the package."""
    values, a, b = {"document": written, "package": reference}, _STEP_REFERENCE.search(written), _STEP_REFERENCE.search(reference)
    if reference.lower() in written.lower() or (a and b and a.group(1, 2) == b.group(1, 2)):
        return make("R-40", "pass", "The document carries this package's reference.", values, subject=subject)
    if a and b:
        return make("R-40", "flag", f"The document's reference is {a[0]}; this package is {reference}.", values, "Check that this is the right document.", subject)
    return make("R-40", "not_checkable", f"The document's own number ({written}) cannot be compared with this package's reference ({reference}).", values, subject=subject)


def check_bidding(entry: dict, plan: dict | None = None, contract: dict | None = None, risk: str | None = None, reference: str | None = None) -> list[dict]:
    plan, contract = plan or {}, contract or {}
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
    if (f := _rated(entry, contract)):
        out.append(f)
    if entry.get("ratedCriteriaWeightPercent") is not None:
        out.append(_weighting(entry, contract, risk))
    for rule, label, mine, planned in (("R-22", "method", methods.code(entry.get("method")), methods.code(entry.get("planMethod") or plan.get("method"))),
                                       ("R-24", "competition type", entry.get("competition"), plan.get("competition"))):
        if mine and planned:
            same = mine == planned
            out.append(make(rule, "pass" if same else "flag", f"The {label} matches the plan." if same else f"The bidding document uses {mine}; the plan says {planned}.",
                            {"bidding": mine, "plan": planned}, "" if same else "Change the document or the plan.", sid))
    if (f := _against_ppsd(entry, contract)):
        out.append(f)
    deadlines = entry.get("deadlines") or {}
    if deadlines.get("notice") and deadlines.get("dataSheet"):
        same = deadlines["notice"] == deadlines["dataSheet"]
        out.append(make("R-38", "pass" if same else "flag", "The notice and the Bid Data Sheet give the same submission deadline." if same else
                        f"The notice gives {deadlines['notice']} as the submission deadline; the Bid Data Sheet gives {deadlines['dataSheet']}.", deadlines,
                        "" if same else "Make the two deadlines the same.", sid))
    if (blanks := entry.get("blanks")) is not None:
        shown = "; ".join(b["text"] + (f" on page {b['page']}" if b.get("page") else "") for b in blanks[:3])
        out.append(make("R-39", "flag", f"{len(blanks)} blank{'s' if len(blanks) != 1 else ''} of the template {'are' if len(blanks) != 1 else 'is'} not filled in before the bidders' "
                        f"forms: {shown}{'; and more' if len(blanks) > 3 else ''}.", {"count": len(blanks)}, "Fill in or remove them.", sid) if blanks else
                   make("R-39", "pass", "No blank of the template is left before the bidders' forms.", {"count": 0}, subject=sid))
    if entry.get("reference") and reference:
        out.append(reference_check(entry["reference"], reference))
    return out


def run(package_id: str, entry: dict) -> dict:
    """The checks with the plan row saved in step 3 and the PPSD contract that row is linked to, when there are any."""
    plan = entries.get(package_id, plan_rules.STEP)
    record = ppsd.current(step_state.project_of(package_id)) or {}
    linked = {link["ppsdContractId"] for link in plan_rules.get_links(package_id).values()}
    contract = next((c for c in record.get("contracts", []) if c["id"] in linked), None)
    risk = (contract or {}).get("riskRating") or (record.get("overallRiskRating") or {}).get("value")
    found = check_bidding(entry, plan, contract, risk, package_id.partition("/")[2] or None)
    items = findings.replace("package", package_id, STEP, found)
    return {"rulePackVersion": rulepack.get().version, "findings": items, "notChecked": rulepack.get().not_checked(STEP)}
