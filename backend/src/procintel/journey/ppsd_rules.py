"""Checks of a PPSD record: the three review routes per contract (R-01 to R-03) and what the PPSD itself must contain (R-10 to R-14, R-27).

A rule only produces a finding for a contract it applies to. A value the record does not hold gives `not_checkable`, never a default.
"""
from __future__ import annotations

from datetime import date

from procintel.journey import findings, ppsd, thresholds
from procintel.journey.findings import make

HIGH_VALUE_USD = 10_000_000
STEP = 2
# Rated Criteria weighting ranges, percent: (high or substantial risk?, high value?) -> (low, high). Regulations 5.50.
WEIGHTINGS = {(True, True): (50, 80), (True, False): (60, 100), (False, True): (10, 40), (False, False): (20, 30)}


def _international(c: dict) -> bool | None:
    return None if c.get("competition") is None else c["competition"] == "international"


def _status(rule: str, record: dict | None, applied_ok: tuple[str, ...], flag_values: tuple[str, ...], ok_msg: str, flag_msg: str,
            missing_msg: str, subject: str) -> dict:
    value = (record or {}).get("value")
    if value in applied_ok:
        return make(rule, "pass", ok_msg, {"value": value}, subject=subject)
    if value in flag_values:
        return make(rule, "flag", flag_msg, {"value": value}, "Record the plan in the PPSD, then run the checks again.", subject)
    return make(rule, "not_checkable", missing_msg, subject=subject)


def _one_year_before(today: date) -> date:
    try:
        return today.replace(year=today.year - 1)
    except ValueError:   # 29 February
        return today.replace(year=today.year - 1, day=28)


def run_ppsd_checks(project_id: str, today: date | None = None) -> list[dict]:
    """Run the PPSD rules on the project's current record and store the findings. LookupError when there is no record."""
    record = ppsd.current(project_id)
    if record is None:
        raise LookupError(project_id)
    today = today or date.today()
    out: list[dict] = []
    project_risk = (record.get("overallRiskRating") or {}).get("value")
    contracts = record.get("contracts", [])

    for c in contracts:
        if c.get("lowValueLowRisk") and c.get("estimatedCostUsd") is None:
            continue   # nothing to route without a cost; a cost makes even a low-value, low-risk activity subject to the thresholds
        sid, risk, cost, cat = c["id"], c.get("riskRating") or project_risk, c.get("estimatedCostUsd"), c["category"]
        for fn in (thresholds.long_form_required, thresholds.prior_review, thresholds.oprc_level):
            f = fn(cat, cost, risk)
            f["subject"] = sid
            out.append(f)
        intl = _international(c)
        big = cost is not None and cost >= HIGH_VALUE_USD
        if big and intl is None:
            out.append(make("R-10", "not_checkable", "The competition type is not recorded, so it is unknown whether Early Market Engagement applies.", subject=sid))
        elif big and intl:
            out.append(_status("R-10", record.get("earlyMarketEngagement"), ("planned",), ("not_planned", "not_stated"),
                               "The PPSD details the Early Market Engagement plan for this contract.",
                               "An international competitive contract at or above US$10 million needs its Early Market Engagement plan and approach in the PPSD.",
                               "The PPSD record does not say whether Early Market Engagement is planned.", sid))
        if intl:
            if c.get("exemption"):
                out.append(make("R-11", "pass", f"Rated Criteria do not apply: {c['exemption']} procurement is excluded.", {"exemption": c["exemption"]}, subject=sid))
            else:
                described = c.get("ratedCriteriaWeightPercent") is not None or (record.get("ratedCriteriaDescribed") or {}).get("value") is True
                env = c.get("envelopes")
                if env == "single" or (env is None and not described and "ratedCriteriaDescribed" in record):
                    out.append(make("R-11", "flag", "International procurement under Bank standard documents uses Rated Criteria in two envelopes; a one-envelope process is not "
                                    "appropriate with Rated Criteria.", {"envelopes": env, "ratedCriteria": described}, "Describe the Rated Criteria and use two envelopes.", sid))
                elif described and env == "two":
                    out.append(make("R-11", "pass", "Rated Criteria are described and two envelopes are used.", {"envelopes": env}, subject=sid))
                else:
                    missing = ([] if described else ["whether Rated Criteria are described"]) + ([] if env else ["how many envelopes are used"])
                    out.append(make("R-11", "not_checkable", f"The record does not say {' and '.join(missing)}.", subject=sid))
            if cat == "works":
                out.append(_status("R-12", record.get("localLabourAssessment"), ("present", "not_applicable"), ("absent", "not_stated"),
                                   "The local labour market assessment is recorded in the PPSD.",
                                   "International works under Bank standard documents need the local labour market assessment, special circumstances and KPIs in the PPSD.",
                                   "The PPSD record does not say whether a local labour assessment is documented.", sid))
        weight = c.get("ratedCriteriaWeightPercent")
        if weight is not None:
            if risk is None or cost is None:
                out.append(make("R-14", "not_checkable", "A risk rating and an estimated cost are needed to check the Rated Criteria weighting.", subject=sid))
            else:
                low, high = WEIGHTINGS[(risk in ("substantial", "high"), cost >= HIGH_VALUE_USD)]
                ok = low <= weight <= high
                out.append(make("R-14", "pass" if ok else "flag",
                                f"The weighting {weight:g}% is {'inside' if ok else 'outside'} the permitted {low}% to {high}% for {risk} risk and "
                                f"{'high' if cost >= HIGH_VALUE_USD else 'low'} value.", {"weightPercent": weight, "rangePercent": [low, high]},
                                "" if ok else "Change the weighting or record why the Bank agreed otherwise.", sid))

    unrated = [c["title"] for c in contracts if not c.get("lowValueLowRisk") and not (c.get("riskRating") or project_risk)]
    if project_risk or (contracts and not unrated):
        out.append(make("R-13", "pass", "A procurement risk rating is stated.", {"projectRating": project_risk}, subject="project"))
    else:
        out.append(make("R-13", "flag", "No procurement risk rating (low, moderate, substantial or high) is stated for the project or for these contracts: "
                        + (", ".join(unrated) or "the project") + ". A risk register score does not count.", {"unrated": unrated},
                        "State the agreed procurement risk rating.", "project"))

    if record.get("documentDate"):
        dated = date.fromisoformat(record["documentDate"])
        stale = dated < _one_year_before(today)
        out.append(make("R-27", "flag" if stale else "pass", f"The PPSD is dated {dated.isoformat()}; it must be updated at least once a year.",
                        {"documentDate": record["documentDate"]}, "Update the PPSD and save a new version." if stale else "", "project"))
    else:
        out.append(make("R-27", "not_checkable", "The PPSD record has no document date.", subject="project"))

    titles = {c["id"]: c["title"] for c in contracts}
    for f in out:
        f["values"] = {**f["values"], "ppsdVersion": record["version"], **({"title": titles[f["subject"]]} if f["subject"] in titles else {})}
    return findings.replace("project", project_id, STEP, out)
