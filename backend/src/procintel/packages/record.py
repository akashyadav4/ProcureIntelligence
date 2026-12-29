"""A package's record, comparable packages, rule warnings and what its plan row leaves blank. Field names are those the
screens already read. What the loaded data does not hold is null or empty, and the answer says why."""
from __future__ import annotations

from datetime import date

from procintel.portfolio import plans, records, rules
from procintel.workspace import facts

GROUPS = {"Goods": "GO", "Works": "CW", "Consultant Services": "CS", "Consulting services": "CS",
          "Non-consulting Services": "NC"}
NO_LESSONS = "No lessons are loaded: project documents have not been read for them."
NO_REVIEW = "No past lessons are loaded, so no findings or actions are written. Only blank fields of the plan are listed."
# the fields a plan row should fill, and where the loaded activity keeps each one
CORE = (("activity_reference", "activity_ref"), ("description", "description"), ("category", "category"),
        ("procurement_method", "method"), ("review_type", "review_type"), ("estimated_amount", "estimated_usd"))
CORE_STEPS = (("planned_notice_or_invitation_date", ("notice", "expression_of_interest", "invitation_to_consultant")),
              ("planned_signing_date", ("signing",)))


def find(package_id: str) -> tuple[dict, dict] | None:
    """(package, project), or None. A package id starts with its project id."""
    project_id = package_id.split("/", 1)[0]
    project = facts.project(project_id) if "/" in package_id else None
    if not project:
        return None
    for package in plans.activities([project_id]):
        if package["package_id"] == package_id:
            return package, project
    return None


def plan_steps(package: dict) -> list[dict]:
    """The milestone rows of the package's activity in the newest plan, in plan order."""
    rows = [m for m in records.table("plan_milestone", [package["project_id"]]) if m["activity_ref"] == package["plan_ref"]]
    return sorted(rows, key=lambda m: m["sequence"])


def step(rows: list[dict], kinds: tuple[str, ...], column: str) -> str | None:
    by_kind = {m["milestone"]: m[column] for m in rows}
    return next((by_kind[k] for k in kinds if by_kind.get(k)), None)


def dates(package: dict, rows: list[dict]) -> dict:
    """Tender start, signing and completion: the notices and awards first, else the plan's actual dates."""
    return {"tender": package["first_notice_on"] or step(rows, ("notice", "expression_of_interest"), "actual_on"),
            "signed": package["signed_on"] or step(rows, ("signing",), "actual_on"),
            "completed": step(rows, ("completion",), "actual_on")}


def state(package: dict, known: dict, today: date) -> tuple[str | None, str | None, str]:
    """(status, phase, reason)."""
    day = today.isoformat()
    deadline = package["deadline_on"]
    if package["status"] == "cancelled":
        return None, None, "The plan marks this package as cancelled."
    if known["completed"] and known["completed"] <= day:
        return "finished", "completion", f"The plan records completion on {known['completed']}."
    if known["signed"]:
        return "active", "contract", f"A contract was signed on {known['signed']}; no completion date is recorded."
    if package["status"] == "awarded":
        return "active", "contract", "The record shows a contract; its signing date is not recorded."
    if deadline and deadline < day:
        if (today - date.fromisoformat(deadline)).days > rules.NO_AWARD_DAYS:
            return "stale", "evaluation", f"Bids were due on {deadline} and no award is published."
        return "active", "evaluation", f"Bids were due on {deadline}; no award is published yet."
    if known["tender"]:
        return "active", "bidding", f"A notice was published on {known['tender']}."
    return None, "planning", "No notice is published for this package."


def warnings(package: dict, today: date) -> list[dict]:
    contracts = facts.contracts([package["project_id"]])
    found = rules.warnings([], [package], today, plans.milestones([package], contracts, today))
    return [w for w in found if w["packageId"] == package["package_id"]]


def summary(package: dict, rows: list[dict], today: date) -> dict:
    known = dates(package, rows)
    status, phase, reason = state(package, known, today)
    end = known["signed"] or today.isoformat()
    age = plans.days(end, known["tender"]) if known["tender"] and end >= known["tender"] else None
    return {
        "packageId": package["package_id"], "projectId": package["project_id"], "description": package["description"],
        "procGroup": GROUPS.get(package["category"], package["category"]), "methodCode": package["method_code"],
        "status": status, "phase": phase, "reason": reason, "ageDays": age, "tenderStart": known["tender"],
        "awardDate": known["signed"], "lastNotice": None, "contractEnd": known["completed"], "forecast": None,
        "warnings": warnings(package, today),
    }


def _documents(doc_id: str | None) -> list[dict]:
    return [{"docId": d["evidenceId"], "type": d["type"], "title": d["title"], "date": d["publishedOn"],
             "pdfUrl": d["url"] if (d["url"] or "").lower().endswith(".pdf") else None, "textUrl": None}
            for d in records.documents({doc_id})]


def comparables(package: dict, project: dict, limit: int) -> list[dict]:
    """Packages of the same category or method in loaded projects of the same country; the closest first."""
    country = (project.get("country") or {}).get("code")
    found = facts.in_country(country) if country else [project]
    names = {p["projectId"]: p for p in found}
    out = []
    for other in plans.activities(sorted(names)):
        if other["package_id"] == package["package_id"] or other["status"] == "cancelled":
            continue
        reasons = []
        if package["method_code"] and other["method_code"] == package["method_code"]:
            reasons.append(f"Same method: {package['method_code']}")
        if package["category"] and other["category"] == package["category"]:
            reasons.append(f"Same category: {package['category']}")
        if not reasons:
            continue
        value, mine = other["contract_value_usd"] or other["estimated_usd"], \
            package["contract_value_usd"] or package["estimated_usd"]
        gap = abs(value - mine) / mine if value and mine else float("inf")
        out.append(((-len(reasons), other["duration_days"] is None, gap, other["package_id"]), {
            "packageId": other["package_id"], "projectId": other["project_id"],
            "projectName": names[other["project_id"]]["name"], "countryCode": country,
            "description": other["description"], "method": other["method_code"],
            "tenderToAwardDays": other["duration_days"], "valueUsd": value, "rebid": None, "reasons": reasons,
            "reason": " · ".join(reasons)}))
    return [row for _, row in sorted(out, key=lambda x: x[0])[:limit]]


def detail(package_id: str, limit: int, today: date | None = None) -> dict | None:
    found = find(package_id)
    if not found:
        return None
    package, project = found
    today = today or date.today()
    return {**summary(package, plan_steps(package), today), "projectName": project["name"],
            "projectUrl": project["projectUrl"], "country": (project.get("country") or {}).get("name"),
            "valueUsd": package["contract_value_usd"] or package["estimated_usd"],
            "closingDate": project["closingDate"], "isr": None, "notices": [],
            "documents": _documents(package["evidence_id"]), "comparables": comparables(package, project, limit)}


def risks_and_lessons(package_id: str, today: date | None = None) -> dict | None:
    found = find(package_id)
    if not found:
        return None
    package, _ = found
    today = today or date.today()
    documents = {d["docId"]: d for d in _documents(package["evidence_id"])}
    plan_doc = documents.get(package["evidence_id"])
    risks = []
    for w in warnings(package, today):
        source = ({"kind": "document", "ref": plan_doc["docId"], "label": plan_doc["title"] or "Procurement plan",
                   "detail": None, "url": plan_doc["pdfUrl"]} if w["evidenceId"] and plan_doc else
                  {"kind": "package", "ref": package_id, "label": "Procurement record", "detail": None,
                   "url": package["url"]})
        risks.append({"id": w["warningId"], "label": w["title"], "level": w["severity"], "stage": None, "basis": "rule",
                      "detail": w["reason"], "sources": [source], "cited": True})
    caveats = [NO_LESSONS, "Risks are fixed rules applied to public records. They ask someone to look; they are not a "
                           "forecast, and no risk listed does not mean low risk."]
    return {"packageId": package_id, "risks": risks, "lessons": [], "caveats": caveats}


def actions(package_id: str) -> dict | None:
    """None for an unknown package; "plan" is False when no plan holds a row for it."""
    found = find(package_id)
    if not found:
        return None
    package, _ = found
    rows = [p for p in records.table("plan_activity", [package["project_id"]])
            if p["activity_ref"] == package["plan_ref"] and p["doc_id"] == package["evidence_id"]]
    if not rows:
        return {"plan": False}
    row, steps = rows[0], plan_steps(package)
    source = {"id": "plan", "location": f"Procurement plan, page {row['pdf_page']}" if row["pdf_page"] else
              "Procurement plan", "evidence": row["description"] or row["activity_ref"],
              "url": next((d["pdfUrl"] for d in _documents(row["doc_id"])), None)}
    missing = [{"field": field, "reason": "Blank in the loaded plan row.", "source_ids": ["plan"]}
               for field, column in CORE if row[column] in (None, "")]
    missing += [{"field": field, "reason": "The plan gives no date for this step.", "source_ids": ["plan"]}
                for field, kinds in CORE_STEPS if not step(steps, kinds, "planned_on")]
    return {"plan": True, "package_id": package_id, "project_id": package["project_id"], "missing_fields": missing,
            "unavailable_fields": [{"field": "findings", "reason": NO_REVIEW, "source_ids": []}],
            "findings": [], "actions": [], "sources": [source]}
