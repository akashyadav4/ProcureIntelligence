"""Procurement activities and their milestones: the package records joined with the newest public procurement plan.

A plan only knows what had happened when it was published. A milestone is `overdue` when it was already late in that plan,
and `due_since_plan` when its date passed after the plan came out, so nobody outside can tell whether it happened.
"""
from __future__ import annotations

import re
from datetime import date

from procintel.portfolio import records

STAGES = {"Completed": "awarded", "Signed": "awarded", "Canceled": "cancelled", "Terminated": "cancelled",
          "Pending Implementation": "planned", "Under Implementation": "open", "Under Review": "open"}
CLOSED = ("Canceled", "Terminated")
METHOD_CODES = {"Request for Bids": "RFB", "Request for Quotations": "RFQ", "Quality And Cost-Based Selection": "QCBS",
                "Individual Consultant Selection": "INDV", "Direct Selection": "DIR", "Least Cost Selection": "LCS",
                "Consultant Qualification Selection": "CQS", "Request for Proposals": "RFP"}
NAMES = {
    "terms_of_reference": "Terms of reference", "expression_of_interest": "Expression of interest notice",
    "shortlist_draft_rfp": "Shortlist and draft request for proposals", "rfp_issued": "Request for proposals issued",
    "prequalification_documents": "Prequalification documents", "prequalification_evaluation": "Prequalification evaluation",
    "draft_documents": "Draft bidding documents", "notice": "Procurement notice", "documents_issued": "Bidding documents issued",
    "opening": "Bid or proposal opening", "evaluation": "Bid evaluation report", "technical_evaluation": "Technical evaluation",
    "combined_evaluation": "Combined evaluation", "invitation_to_consultant": "Invitation to the consultant",
    "draft_negotiated_contract": "Draft negotiated contract", "signing": "Contract signed", "completion": "Contract completed"}


def days(later: str, earlier: str) -> int:
    return (date.fromisoformat(later) - date.fromisoformat(earlier)).days


def activities(project_ids: list[str]) -> list[dict]:
    """Every procurement activity once: those with a notice or an award, then those only a plan mentions."""
    packages = records.table("package_view", project_ids)
    by_package: dict[str, dict] = {}
    alone = []
    for p in records.table("plan_activity", project_ids):
        if not p["package_id"]:
            alone.append(p)
            continue
        kept = by_package.get(p["package_id"])     # reissued activities: the live one wins, then the newer plan
        rank = (p["status"] not in CLOSED, p["plan_date"])
        if not kept or rank > (kept["status"] not in CLOSED, kept["plan_date"]):
            by_package[p["package_id"]] = p
    out = [_joined(k, by_package.get(k["package_id"])) for k in packages]
    for p in alone:
        out.append(_joined({
            "package_id": f"{p['project_id']}/{p['activity_ref']}", "project_id": p["project_id"], "reference": p["activity_ref"],
            "description": p["description"], "category": p["category"], "method_code": METHOD_CODES.get(p["method"]),
            "status": "unknown", "first_notice_on": None, "deadline_on": None, "signed_on": None, "notice_count": 0,
            "contract_count": 0, "contract_value_usd": None, "url": None}, p))
    return out


# what stands second in a reference that names no agency: the kind of procurement or its method
NOT_AGENCIES = {"CW", "GO", "CS", "NC", "RFB", "RFQ", "RFP", "QCBS", "CQS", "LCS", "FBS", "QBS", "INDV", "DIR", "CDS", "ICB", "NCB"}


def agency_of(reference: str | None) -> tuple[str, str] | None:
    """(country code, agency code) from a reference such as KE-NWWDA-229129-CW-RFB or MK-MOF-CW-NCB-001-22."""
    parts = (reference or "").replace("/", "-").replace(" ", "").upper().split("-")
    if len(parts) < 3 or not re.fullmatch(r"[A-Z]{2}", parts[0]) or parts[0] in NOT_AGENCIES:
        return None
    return (parts[0], parts[1]) if re.search(r"[A-Z]", parts[1]) and parts[1] not in NOT_AGENCIES else None


def _joined(package: dict, plan: dict | None) -> dict:
    plan = plan or {}
    status = package["status"]
    if status == "unknown" and plan.get("status") in STAGES:
        status = STAGES[plan["status"]]
    agency = agency_of(package["reference"])
    return {**package, "status": status, "plan_status": plan.get("status"), "component": plan.get("component"),
            "review_type": plan.get("review_type"), "market_approach": plan.get("market_approach"),
            "estimated_usd": plan.get("estimated_usd"), "agency": agency[1] if agency else None,
            "duration_days": days(package["signed_on"], package["first_notice_on"])
            if package["signed_on"] and package["first_notice_on"] and package["signed_on"] >= package["first_notice_on"] else None,
            "owner": None, "plan_ref": plan.get("activity_ref"), "plan_published_on": plan.get("plan_date"),
            "evidence_id": plan.get("doc_id"), "evidence_page": plan.get("pdf_page")}


def milestones(found: list[dict], contracts: list[dict], today: date) -> list[dict]:
    ids = sorted({k["project_id"] for k in found})
    steps: dict[tuple, list[dict]] = {}
    for m in records.table("plan_milestone", ids):
        steps.setdefault((m["project_id"], m["activity_ref"]), []).append(m)
    linked: dict[str, list[str]] = {}
    for c in contracts:
        if c["package_id"]:
            linked.setdefault(c["package_id"], []).append(c["contract_id"])
    out = []
    for k in found:
        own = sorted(steps.get((k["project_id"], k["plan_ref"]), []), key=lambda m: m["sequence"])
        # the award data knows the signing date even where the plan has not recorded it
        own = [{**m, "actual_on": k["signed_on"], "from_award": True}
               if m["milestone"] == "signing" and not m["actual_on"] and k["signed_on"] else m for m in own]
        contract_ids = linked.get(k["package_id"], [])
        last_done = max((m["sequence"] for m in own if m["actual_on"]), default=0)
        for m in own:
            out.append(_milestone(k, m["milestone"], m["sequence"], m["planned_on"], m["actual_on"], contract_ids,
                                  _status(k, m, last_done, today),
                                  "procurement plan, contract awards" if m.get("from_award") else "procurement plan", m["plan_date"],
                                  m["doc_id"], m["pdf_page"]))
        have = {m["milestone"] for m in own}
        if k["deadline_on"] and "opening" not in have:
            due = k["deadline_on"]
            status = ("closed" if k["status"] == "cancelled" else "date_not_reported" if k["status"] == "awarded" else
                      "upcoming" if due >= today.isoformat() else "passed_no_award")
            out.append(_milestone(k, "bid_deadline", 10, due, None, contract_ids, status, "procurement notice"))
        if k["signed_on"] and "signing" not in have:
            out.append(_milestone(k, "signing", 17, None, k["signed_on"], contract_ids, "done", "contract awards"))
    return out


def _status(package: dict, m: dict, last_done: int, today: date) -> str:
    if m["actual_on"]:
        return "done"
    if package["plan_status"] in CLOSED:
        return "closed"
    signed = package["plan_status"] in ("Signed", "Completed") and m["milestone"] != "completion"
    if m["sequence"] < last_done or signed or package["plan_status"] == "Completed":
        return "date_not_reported"
    if not m["planned_on"]:
        return "no_date"
    if m["planned_on"] >= today.isoformat():
        return "upcoming"
    return "overdue" if m["planned_on"] < m["plan_date"] else "due_since_plan"


def _milestone(k: dict, kind: str, sequence: int, planned: str | None, actual: str | None, contract_ids: list[str], status: str,
               source: str, as_of: str | None = None, evidence: str | None = None, page: int | None = None) -> dict:
    late = None
    if planned and actual:
        late = days(actual, planned)
    elif status == "overdue":
        late = days(as_of, planned)
    return {"milestoneId": f"{k['package_id']}#{kind}", "type": kind, "name": NAMES.get(kind, "Bids due"),
            "obligation": "contract" if kind == "completion" else "procurement", "sequence": sequence,
            "packageId": k["package_id"], "contractId": contract_ids[0] if kind == "completion" and len(contract_ids) == 1 else None,
            "contractIds": contract_ids if kind == "completion" else [], "projectId": k["project_id"], "plannedOn": planned,
            "expectedOn": None, "actualOn": actual, "status": status, "daysLate": late, "asOf": as_of, "source": source,
            "evidenceId": evidence, "evidencePage": page}


def dependencies(found: list[dict], steps: list[dict], projects: list[dict]) -> list[dict]:
    """Which unfinished step waits for which. Inferred from the order of the steps in the plan; no source documents it."""
    closing = {p["projectId"]: p["closingDate"] for p in projects}
    open_steps: dict[str, list[dict]] = {}
    for m in steps:
        if m["status"] in ("overdue", "due_since_plan", "upcoming"):
            open_steps.setdefault(m["packageId"], []).append(m)
    out = []
    for package, own in open_steps.items():
        own.sort(key=lambda m: m["sequence"])
        for before, after in zip(own, own[1:]):
            out.append({"dependencyId": f"{before['milestoneId']}>{after['type']}", "upstreamMilestoneId": before["milestoneId"],
                        "downstreamMilestoneId": after["milestoneId"], "downstreamProjectId": None, "packageId": package,
                        "nature": "order of the steps in the procurement plan", "relationship": "inferred",
                        "potentialImpact": f"{after['name']} cannot follow until this step is done.",
                        "validation": "not validated", "evidenceId": before["evidenceId"]})
        last = own[-1]
        end = closing.get(last["projectId"])
        if last["type"] == "completion" and end and last["plannedOn"]:
            passed = last["plannedOn"] > end
            out.append({"dependencyId": f"{last['milestoneId']}>closing", "upstreamMilestoneId": last["milestoneId"],
                        "downstreamMilestoneId": None, "downstreamProjectId": last["projectId"], "packageId": package,
                        "nature": "contract completion before the project closes", "relationship": "inferred",
                        "potentialImpact": f"Planned completion is {'after' if passed else 'before'} the closing date {end}.",
                        "validation": "not validated", "evidenceId": last["evidenceId"]})
    return out
