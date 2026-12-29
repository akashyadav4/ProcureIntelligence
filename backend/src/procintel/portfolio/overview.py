"""GET /portfolio: each record once, related by id. What no public source holds is null and listed under coverage."""
from __future__ import annotations

from datetime import date, timedelta

from procintel.portfolio import plans, progress, records, rules, store
from procintel.projects import catalog

UPCOMING_DAYS = 30
MISSING = {
    "contractManagers": "No public source names the manager of a contract: an admin assigns contracts.",
    "owners": "No public source names the owner of an activity or contract.",
    "practice": "The public project record does not give the practice.",
    "amendments": "Contract amendments are not published as data. Project restructurings are under projectChanges.",
    "contractPhysicalProgress": "Physical progress per contract is not published. The project view has what the documents state.",
    "expectedDates": "Plans give planned and actual dates, not expected ones.",
    "resolvedWarnings": "Warnings are worked out on each request and their earlier states are not stored.",
    "monthlyPlannedDisbursement": "The disbursement plan is by fiscal year; see disbursement.byFiscalYear.",
}
PARTIAL = {
    "milestones": "Dates come from the newest public procurement plan of each agency; asOf on a milestone says when it was "
                  "published. A date that passed later has the status due_since_plan.",
    "dependencies": "Inferred from the order of the steps in a plan; no source documents a dependency.",
    "history": "Delays are counted only for activities whose plan was published after that month; otherwise null.",
}


def scope(username: str, view: str, project_id: str | None, all_accessible: bool = False) -> tuple[list[str], list[str] | None, str]:
    """(projects, contracts or None for all of those projects, how the scope was chosen)."""
    if all_accessible and not project_id:
        return [r["project_id"] for r in records.rows("SELECT project_id FROM project_profile ORDER BY 1")], None, "all accessible records"
    if view == "contract_manager":
        ids = store.assigned(username, "contract")
        if project_id:
            found = records.table("contract_view", [project_id])
            return [project_id], [c["contract_id"] for c in found], "chosen project"
        marks = ", ".join("?" for _ in ids)
        projects = [r["project_id"] for r in records.rows(
            f"SELECT DISTINCT project_id FROM contract_view WHERE contract_id IN ({marks}) ORDER BY 1", ids)] if ids else []
        return projects, ids, "assigned contracts"
    if project_id:
        return [project_id], None, "chosen project"
    led = [r["project_id"] for r in records.rows(
        "SELECT DISTINCT project_id FROM project_team WHERE lower(email) = ?", [username.lower()])]
    return sorted(set(led) | set(store.assigned(username, "project"))), None, "team lead or assigned projects"


def _chosen(value: str | None, wanted: list[str] | None) -> bool:
    return not wanted or (value or "").lower() in {w.lower() for w in wanted}


def _project_fits(p: dict, filters: dict) -> bool:
    country = p["country"] or {}
    return (_chosen(country.get("region"), filters.get("region"))
            and (_chosen(country.get("code"), filters.get("country")) or _chosen(country.get("name"), filters.get("country")))
            and _chosen(p["sector"], filters.get("sector")) and _chosen(p.get("practice"), filters.get("practice"))
            and (not filters.get("theme") or any(_chosen(x["name"], filters["theme"]) for x in p["themes"]))
            and (not filters.get("projectLead") or any(_chosen(x, filters["projectLead"]) for x in p["teamLeads"])))


def portfolio(username: str, view: str, project_id: str | None = None, period: int = 7, filters: dict | None = None,
              today: date | None = None, *, all_accessible: bool = False) -> dict:
    """`filters` holds lists of wanted values: region, country, sector, theme, practice, projectLead, category, method, stage
    and severity."""
    today, filters = today or date.today(), {k: v for k, v in (filters or {}).items() if v}
    ids, contract_ids, basis = scope(username, view, project_id, all_accessible)
    projects = [p for p in catalog.projects(ids, today) if _project_fits(p, filters)]
    ids = [p["projectId"] for p in projects]
    packages = plans.activities(ids)
    contracts = records.table("contract_view", ids)
    if contract_ids is not None:
        contracts = [c for c in contracts if c["contract_id"] in set(contract_ids)]
        packages = [k for k in packages if k["package_id"] in {c["package_id"] for c in contracts}]
    if any(filters.get(f) for f in ("category", "method", "stage")):
        packages = [k for k in packages if _chosen(k["category"], filters.get("category"))
                    and _chosen(k["method_code"], filters.get("method")) and _chosen(k["status"], filters.get("stage"))]
        contracts = [c for c in contracts if c["package_id"] in {k["package_id"] for k in packages}]
    milestones = plans.milestones(packages, contracts, today)
    indicators = [{**i, "projectId": p} for p in ids for i in progress.indicators(p)]
    found = [w for w in rules.warnings(projects, packages, today, milestones, indicators) if _chosen(w["severity"], filters.get("severity"))]
    manager = view == "contract_manager"
    if manager and basis != "all accessible records":
        chosen = {c["contract_id"] for c in contracts}
        found = [w for w in found if w["contractId"] in chosen or not w["packageId"]]

    completion = {c: m for m in milestones if m["obligation"] == "contract" for c in m["contractIds"]}
    plan_status = {k["package_id"]: k["plan_status"] for k in packages}
    contracts = [{**c, "implementation_status": plan_status.get(c["package_id"]),
                  "planned_completion_on": completion.get(c["contract_id"], {}).get("plannedOn"),
                  "actual_completion_on": completion.get(c["contract_id"], {}).get("actualOn"),
                  "planned_progress_percent": None, "actual_progress_percent": None, "owner": None} for c in contracts]

    since = (today - timedelta(days=period)).isoformat()
    soon = (today + timedelta(days=UPCOMING_DAYS)).isoformat()
    due = [m for m in milestones if m["status"] == "upcoming" and m["plannedOn"] <= soon]
    late = [m for m in milestones if m["status"] == "overdue"]
    upcoming = {m["packageId"] for m in due if m["obligation"] == "procurement"}
    warned = {w["packageId"] for w in found if w["packageId"]}
    new = [w for w in found if w["raisedOn"] >= since]
    mine = {c["contract_id"] for c in contracts}
    health = ({"monitoredContracts": len(contracts),
               "contractsWithOverdueMilestones": len({c for m in late for c in m["contractIds"]} & mine),
               "contractsWithAmendments": None,
               "contractsDueNext30Days": len({c for m in due for c in m["contractIds"]} & mine)} if manager else
              {"activeProjects": sum(1 for p in projects if p["status"] == "Active"),
               "activitiesOverdue": len({m["packageId"] for m in late if m["obligation"] == "procurement"}),
               "activitiesDueNext30Days": len(upcoming), "dueActivitiesWithWarnings": len(upcoming & warned)})
    linked = [w for w in new if w["contractId"]]
    paid = progress.disbursement(ids)
    changes = progress.changes(ids)
    used = {r.get("evidenceId") for group in (milestones, found, changes, indicators) for r in group}
    used |= {k["evidence_id"] for k in packages} | {y["evidenceId"] for d in paid for y in d["byFiscalYear"]}
    everything = records.table("plan_activity", ids)
    return {
        "context": {"view": view, "scopeBasis": basis, "reportingDate": today.isoformat(), "comparisonDays": period,
                    "upcomingDays": UPCOMING_DAYS, "projectIds": ids, "contractIds": sorted(mine) if manager else None,
                    "filters": filters, "latestPlanPublishedOn": max((a["plan_date"] for a in everything), default=None),
                    "note": None if ids else ("No accessible records match this scope." if all_accessible else
                                             "Nothing is assigned to you, or nothing matches. Pass projectId, or ask an admin "
                                             "to assign it.")},
        "health": health,
        "whatChanged": {"since": since, "projectsWithNewWarnings": len({w["projectId"] for w in new}),
                        "newHighSeverityWarnings": sum(1 for w in new if w["severity"] == "high"),
                        "newContractWarnings": len(linked), "newAmendmentWarnings": None, "resolvedWarnings": None},
        "projects": [{**p, "practice": None} for p in projects],
        "financing": records.table("financing_view", ids),
        "disbursement": paid,
        "activities": packages,
        "contracts": contracts,
        "milestones": milestones,
        "warnings": found,
        "amendments": None,
        "projectChanges": changes,
        "dependencies": None if manager else plans.dependencies(packages, milestones, projects),
        "history": progress.history(ids, packages, milestones, contracts, today) if ids else [],
        "filterOptions": {
            "region": sorted({p["country"]["region"] for p in projects if p["country"] and p["country"]["region"]}),
            "country": sorted({p["country"]["code"] for p in projects if p["country"]}),
            "sector": sorted({p["sector"] for p in projects if p["sector"]}),
            "theme": sorted({x["name"] for p in projects for x in p["themes"]}), "practice": [],
            "projectLead": sorted({x for p in projects for x in p["teamLeads"]}),
            "category": sorted({k["category"] for k in packages if k["category"]}),
            "method": sorted({k["method_code"] for k in packages if k["method_code"]}),
            "stage": sorted({k["status"] for k in packages}), "severity": list(rules.ORDER)},
        "evidence": records.sources(),
        "documents": records.documents(used),
        "widgets": {"indicators": ["activityCount", "delayedActivities", "upcomingActivities", "averageProcurementDuration",
                                   "contractValue", "delayedContracts", "activeWarnings", "disbursedUsd", "plannedDisbursementUsd"],
                    "groupBy": ["project", "country", "region", "sector", "procurementMethod"], "saved": []},
        "coverage": [{"item": k, "status": "missing", "reason": v} for k, v in MISSING.items()]
        + [{"item": k, "status": "partial", "reason": v} for k, v in PARTIAL.items()],
    }
