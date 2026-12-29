"""The stages and milestones of one package, from the planned and actual dates of the newest procurement plan.
There is no forecast model, so predicted days and dates are always empty."""
from __future__ import annotations

from datetime import date

from procintel.packages import record
from procintel.portfolio import plans, records

NOTICE = ("notice", "expression_of_interest", "invitation_to_consultant")
STAGES = (  # key, label, from, to
    ("preparation_to_tender", "Draft documents to tender notice", ("draft_documents", "terms_of_reference"), NOTICE),
    ("tender_to_award", "Tender notice to award", NOTICE, ("evaluation", "combined_evaluation")),
    ("award_to_signing", "Award to contract signing", ("evaluation", "combined_evaluation"), ("signing",)),
    ("tender_to_signing", "Tender notice to contract signing", NOTICE, ("signing",)),
    ("signing_to_completion", "Contract signing to completion", ("signing",), ("completion",)),
)
NO_FORECAST = "There is no forecast model, so predicted days and dates are empty."
NO_AWARD = "The plan dates the evaluation report, not the award, so this stage ends at that report."


def _gap(start: str | None, end: str | None) -> int | None:
    return plans.days(end, start) if start and end and end >= start else None


def build(package: dict, planned: bool = True, today: date | None = None, documents: dict | None = None,
          rows: list[dict] | None = None) -> dict:
    today = today or date.today()
    rows = record.plan_steps(package) if rows is None else rows
    known = record.dates(package, rows)
    actual = {m["milestone"]: m["actual_on"] for m in rows}
    plan = {m["milestone"]: m["planned_on"] if planned else None for m in rows}
    order = {m["milestone"]: m["sequence"] for m in rows}
    for kind, day, sequence in (("notice", known["tender"], 8), ("signing", known["signed"], 17)):
        if day and not actual.get(kind):
            actual[kind], order[kind] = day, order.get(kind, sequence)
            plan.setdefault(kind, None)

    def pick(values: dict, kinds: tuple[str, ...]) -> str | None:
        return next((values[k] for k in kinds if values.get(k)), None)

    ended = bool(known["completed"] and known["completed"] <= today.isoformat())
    cancelled = package["status"] == "cancelled"
    stages = []
    for key, label, before, after in STAGES:
        start, end = pick(actual, before), pick(actual, after)
        # once a contract is signed the stages before it are over, even where the plan did not record their dates
        done = bool(end or (key != "signing_to_completion" and actual.get("signing")) or ended)
        stages.append({
            "key": key, "label": label,
            "status": "completed" if done else "in_progress" if start and not cancelled else "pending",
            "plannedDays": _gap(pick(plan, before), pick(plan, after)), "actualDays": _gap(start, end),
            "predictedDays": None, "start": start or pick(plan, before), "end": end or pick(plan, after),
            "note": NO_AWARD if key in ("tender_to_award", "award_to_signing") else None})
    zero_planned, zero_actual = pick(plan, NOTICE), pick(actual, NOTICE)
    milestones = [{
        "key": kind, "label": plans.NAMES.get(kind, kind.replace("_", " ").capitalize()), "plannedDate": plan.get(kind),
        "actualDate": actual.get(kind), "predictedDate": None,
        "plannedDays": plans.days(plan[kind], zero_planned) if plan.get(kind) and zero_planned else None,
        "actualDays": plans.days(actual[kind], zero_actual) if actual.get(kind) and zero_actual else None,
        "predictedDays": None} for kind in sorted(order, key=order.get)]
    doc_id = package["evidence_id"]
    if documents is None:
        documents = {d["evidenceId"]: d for d in records.documents({doc_id})}
    document = documents.get(doc_id)
    caveats = [NO_FORECAST]
    if not rows:
        caveats.append("The latest public procurement plan has no dated row for this package.")
    if not planned:
        caveats.append("Planned days were not requested.")
    return {
        "packageId": package["package_id"], "projectId": package["project_id"], "asOf": today.isoformat(),
        "status": record.state(package, known, today)[0] or package["status"], "contractEnded": ended,
        "plan": {"docId": doc_id, "date": package["plan_published_on"], "url": document["url"] if document else None,
                 "locatedBy": "plan table"} if doc_id and planned else None,
        "stages": stages, "milestones": milestones, "caveats": caveats}


def one(package_id: str, planned: bool = True) -> dict | None:
    found = record.find(package_id)
    return build(found[0], planned) if found else None


def project(project_id: str, planned: bool = True) -> dict:
    packages = plans.activities([project_id])
    documents = {d["evidenceId"]: d for d in records.documents({p["evidence_id"] for p in packages})}
    steps: dict[str, list[dict]] = {}       # read once for the project, not once per package
    for m in sorted(records.table("plan_milestone", [project_id]), key=lambda m: m["sequence"]):
        steps.setdefault(m["activity_ref"], []).append(m)
    found = [build(p, planned, documents=documents, rows=steps.get(p["plan_ref"], [])) for p in packages]
    return {"projectId": project_id, "count": len(found), "packages": found}
