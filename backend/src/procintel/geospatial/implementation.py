"""One project's physical implementation, from its progress reports, restructuring papers and procurement plans."""
from __future__ import annotations

from datetime import date

from procintel.geospatial import places
from procintel.portfolio import plans, progress, records, rules
from procintel.projects import catalog

RATINGS = {"implementation_progress": "Implementation progress", "development_objective": "Development objective",
           "overall_risk": "Overall risk"}
WORK_STATUS = {"Completed": "completed", "Signed": "in_progress", "Canceled": "cancelled", "Terminated": "terminated",
               "Pending Implementation": "planned", "Under Implementation": "in_procurement", "Under Review": "in_procurement"}

SETTLED = ("Completed", "Signed", "Canceled", "Terminated")


def _compare(old: dict | None, new: dict, names: dict[str, str]) -> list[dict]:
    if not old:
        return []
    out = [{"what": "rating", "id": k, "name": RATINGS[k], "from": old["ratings"].get(k), "to": v}
           for k, v in new["ratings"].items() if old["ratings"].get(k) not in (None, v)]
    out += [{"what": "indicator", "id": k, "name": names.get(k, k), "from": old["indicators"][k], "to": v}
            for k, v in new["indicators"].items() if old["indicators"].get(k) not in (None, v)]
    return out


def view(project_id: str, as_of: str | None = None, compare_to: str | None = None, today: date | None = None) -> dict | None:
    """`as_of` shows the latest report published by that date; `compare_to` picks the earlier report to compare with."""
    today = today or date.today()
    project = catalog.get_project(project_id, today)
    if not project:
        return None
    reports = progress.reports(project_id)
    seen = [r for r in reports if not as_of or r["reportedOn"] <= as_of]
    latest = seen[-1] if seen else None
    earlier = [r for r in seen[:-1] if not compare_to or r["reportedOn"] <= compare_to]
    previous = earlier[-1] if earlier else None
    indicators = progress.indicators(project_id, latest["reportNo"]) if latest else []
    names = {progress.key(r["name"]): r["name"] for r in records.table("result_indicator", [project_id])}
    facts = [f for f in records.table("site_progress", [project_id]) if not as_of or f["as_of"] <= as_of]
    overall = max((f for f in facts if f["is_overall"]), key=lambda f: f["as_of"], default=None)

    contracts = records.table("contract_view", [project_id])
    packages = plans.activities([project_id])
    milestones = plans.milestones(packages, contracts, today)
    locations = records.table("location_view", [project_id])
    links = places.relationships(packages, locations)
    where: dict[str, list[dict]] = {}
    for link in links:
        where.setdefault(link["fromId"], []).append(link)
    steps: dict[str, dict[str, dict]] = {}
    for m in milestones:
        steps.setdefault(m["packageId"], {})[m["type"]] = m

    works = [k for k in packages if k["category"] == "Works" and (not as_of or (k["signed_on"] or "0") <= as_of)]
    activities = []
    for k in works:
        signing, completion = steps.get(k["package_id"], {}).get("signing", {}), steps.get(k["package_id"], {}).get("completion", {})
        activities.append({
            "activityId": k["package_id"], "packageId": k["package_id"], "name": k["description"], "component": k["component"],
            "contractIds": [c["contract_id"] for c in contracts if c["package_id"] == k["package_id"]], "agency": k["agency"],
            "status": "contract_signed" if k["signed_on"] and k["plan_status"] not in SETTLED else
            WORK_STATUS.get(k["plan_status"], "unknown"),
            "plannedStartOn": signing.get("plannedOn"), "actualStartOn": signing.get("actualOn"),
            "startBasis": "contract signature", "plannedCompletionOn": completion.get("plannedOn"),
            "actualCompletionOn": completion.get("actualOn"), "plannedQuantity": None, "actualQuantity": None, "unit": None,
            "progressPercent": None, "asOf": k["plan_published_on"],
            "locationIds": [x["toId"] for x in where.get(k["package_id"], [])],
            "locationBasis": sorted({x["type"] for x in where.get(k["package_id"], [])}), "evidenceId": k["evidence_id"],
            "evidencePage": k["evidence_page"]})

    observations = [{"observationId": f"{project_id}:{f['fact_no']}", "activity": f["activity"], "agency": f["agency"],
                     "locationId": f["location_id"], "place": f["place"], "status": f["status"], "percent": f["percent"],
                     "isWholeProject": f["is_overall"], "observedOn": f["as_of"], "statement": f["quote"],
                     "verification": "reported", "evidenceId": f["doc_id"], "evidencePage": f["pdf_page"]} for f in facts]
    sites = []
    for x in locations:
        own = [o for o in observations if o["locationId"] == x["location_id"]]
        done = {o["status"] for o in own}
        sites.append({
            "siteId": x["location_id"], "locationId": x["location_id"], "name": x["name"], "type": "area", "route": None,
            "boundary": None, "status": None if not own else places.area_status(done),
            "statusBasis": "documents that name the area" if own else None,
            "lastObservedOn": max((o["observedOn"] for o in own), default=None),
            "observationIds": [o["observationId"] for o in own],
            "activityIds": [a["activityId"] for a in activities if x["location_id"] in a["locationIds"]],
            "precision": x["precision"], "isApproximate": x["is_approximate"]})

    open_steps = [m for m in milestones if m["packageId"] in {k["package_id"] for k in works}
                  and m["status"] in ("overdue", "due_since_plan", "upcoming")]
    remaining = [{"indicatorId": i["indicatorId"], "name": i["name"], "unit": i["unit"],
                  "remaining": round(abs(i["planned"] - i["actual"]), 4)} for i in indicators if i["met"] is False]
    changes = progress.changes([project_id])
    with_project = [{**i, "projectId": project_id} for i in indicators]
    counts: dict[str, int] = {}
    for a in activities:
        counts[a["status"]] = counts.get(a["status"], 0) + 1
    history = [{**r, "changesSincePrevious": _compare(reports[n - 1] if n else None, r, names)} for n, r in enumerate(reports)]
    used = {o["evidenceId"] for o in observations} | {a["evidenceId"] for a in activities} | {r["evidenceId"] for r in reports}
    used |= {c["evidenceId"] for c in changes}
    return {
        "context": {"projectId": project_id, "asOf": as_of, "reportingDate": today.isoformat(),
                    "availableDates": [r["reportedOn"] for r in reports],
                    "comparedWith": previous["reportedOn"] if previous else None},
        "project": project,
        "overview": {
            "status": latest["ratings"].get("implementation_progress") if latest else None,
            "statusBasis": "World Bank implementation progress rating" if latest else None,
            "ratings": latest["ratings"] if latest else {}, "plannedProgressPercent": None,
            "actualProgressPercent": overall["percent"] if overall else None,
            "progressScope": overall["activity"] if overall else None, "progressStatement": overall["quote"] if overall else None,
            "progressEvidenceId": overall["doc_id"] if overall else None,
            "latestProgressOn": max([o["observedOn"] for o in observations] + [r["reportedOn"] for r in seen], default=None),
            "plannedCompletionOn": project["closingDate"], "expectedCompletionOn": None, "activitiesByStatus": counts,
            "sitesWithObservations": sum(1 for s in sites if s["observationIds"]), "sites": len(sites)},
        "locations": locations,
        "sites": sites,
        "activities": activities,
        "relatedWorksContracts": [c for c in contracts if c["category"] == "Works"],
        "plannedAndActualWork": {"measures": indicators, "geometry": None,
                                 "note": "Reported quantities for the whole project. No source gives a completed footprint."},
        "latestDevelopment": None if not latest else {
            "reportNo": latest["reportNo"], "reportedOn": latest["reportedOn"], "evidenceId": latest["evidenceId"],
            "verification": "reported", "ageDays": (today - date.fromisoformat(latest["reportedOn"])).days,
            "changesSincePrevious": _compare(previous, latest, names), "observations": observations},
        "history": {"earliest": reports[0]["reportedOn"], "latest": reports[-1]["reportedOn"], "reports": history,
                    "indicatorNames": names, "projectChanges": changes} if reports else None,
        "futurePlan": {"milestones": open_steps, "remainingQuantities": remaining, "approval": "public procurement plan",
                       "asOf": max((a["asOf"] for a in activities if a["asOf"]), default=None),
                       "dependencies": plans.dependencies(works, open_steps, [project])},
        "imagery": None,
        "relationships": [x for x in links if x["fromId"] in {k["package_id"] for k in works}],
        "warnings": rules.warnings([project], packages, today, milestones, with_project),
        "evidence": records.sources(),
        "documents": records.documents(used),
        "coverage": [{"item": item, "status": status, "reason": reason} for item, status, reason in (
            ("sites", "partial", "Areas from the project record with approximate points. No public source gives work sites, "
                                 "boundaries or routes."),
            ("activities", "partial", "Works in the public procurement plans. Their quantities are not published."),
            ("physicalProgress", "partial", "Only what progress reports and restructuring papers state in words. There is no "
                                            "planned percentage to compare with and no figure per contract."),
            ("verification", "missing", "Statements are reported by the project, not verified on site."),
            ("imagery", "missing", "No imagery or inspection source is connected."))],
    }
