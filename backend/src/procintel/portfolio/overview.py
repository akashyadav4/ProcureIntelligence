"""GET /portfolio: each record once, related by id. What no public source holds is null and listed under coverage."""
from __future__ import annotations

from datetime import date, timedelta

from procintel.portfolio import records, rules, store
from procintel.projects import catalog

UPCOMING_DAYS = 30
MISSING = {
    "contractManagers": "No public source names the manager of a contract: an admin assigns contracts.",
    "plannedMilestones": "Procurement plans are not loaded, so planned milestone dates are only the bid deadlines in notices.",
    "owners": "No public source names the owner of an activity or contract.",
    "amendments": "Contract amendments are not published as data.",
    "dependencies": "Delivery dependencies are not recorded in the loaded sources.",
    "physicalProgress": "Planned and actual physical progress are not published as data.",
    "plannedDisbursement": "Only the actual disbursement to date is loaded.",
    "history": "Six months of earlier observations are not stored yet.",
    "usdComparableForecasts": "No forecasting model runs on the new data.",
}


def _milestones(packages: list[dict]) -> list[dict]:
    out = []
    for k in packages:
        if k["deadline_on"]:
            done = k["status"] == "awarded"
            out.append({"milestoneId": f"{k['package_id']}#bid_deadline", "type": "bid_deadline", "name": "Bids due",
                        "packageId": k["package_id"], "contractId": None, "projectId": k["project_id"],
                        "plannedOn": k["deadline_on"], "expectedOn": None, "actualOn": None,
                        "status": "done" if done else "passed_no_award", "source": "procurement notice"})
        if k["signed_on"]:
            out.append({"milestoneId": f"{k['package_id']}#signing", "type": "signing", "name": "Contract signed",
                        "packageId": k["package_id"], "contractId": None, "projectId": k["project_id"],
                        "plannedOn": None, "expectedOn": None, "actualOn": k["signed_on"], "status": "done",
                        "source": "contract awards"})
    return out


def scope(username: str, view: str, project_id: str | None) -> tuple[list[str], list[str] | None, str]:
    """(projects, contracts or None for all of those projects, how the scope was chosen)."""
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


def portfolio(username: str, view: str, project_id: str | None = None, period: int = 7, category: str | None = None,
              method: str | None = None, stage: str | None = None, severity: str | None = None,
              today: date | None = None) -> dict:
    today = today or date.today()
    ids, contract_ids, basis = scope(username, view, project_id)
    projects = [p for p in (catalog.get_project(i, today) for i in ids) if p]
    ids = [p["projectId"] for p in projects]
    packages = records.table("package_view", ids)
    contracts = records.table("contract_view", ids)
    if contract_ids is not None:
        contracts = [c for c in contracts if c["contract_id"] in set(contract_ids)]
        packages = [k for k in packages if k["package_id"] in {c["package_id"] for c in contracts}]
    packages = [k for k in packages if (not category or k["category"] == category) and (not method or k["method_code"] == method)
                and (not stage or k["status"] == stage)]
    if category or method or stage:
        contracts = [c for c in contracts if c["package_id"] in {k["package_id"] for k in packages}]
    found = rules.warnings(projects, packages, today)
    if severity:
        found = [w for w in found if w["severity"] == severity]
    milestones = _milestones(packages)

    since = (today - timedelta(days=period)).isoformat()
    soon = (today + timedelta(days=UPCOMING_DAYS)).isoformat()
    upcoming = {m["packageId"] for m in milestones
                if m["status"] != "done" and m["plannedOn"] and today.isoformat() <= m["plannedOn"] <= soon}
    warned = {w["packageId"] for w in found if w["packageId"]}
    new = [w for w in found if w["raisedOn"] >= since]
    missing = dict(MISSING)
    health = ({"monitoredContracts": len(contracts), "contractsWithOverdueMilestones": None, "contractsWithAmendments": None,
               "contractsDueNext30Days": None} if view == "contract_manager" else
              {"activeProjects": sum(1 for p in projects if p["status"] == "Active"), "activitiesOverdue": None,
               "activitiesDueNext30Days": len(upcoming), "dueActivitiesWithWarnings": len(upcoming & warned)})
    return {
        "context": {"view": view, "scopeBasis": basis, "reportingDate": today.isoformat(), "comparisonDays": period,
                    "upcomingDays": UPCOMING_DAYS, "projectIds": ids,
                    "note": None if ids else "Nothing is assigned to you. Pass projectId, or ask an admin to assign it."},
        "health": health,
        "whatChanged": {"since": since, "projectsWithNewWarnings": len({w["projectId"] for w in new}),
                        "newHighSeverityWarnings": sum(1 for w in new if w["severity"] == "high"), "resolvedWarnings": None},
        "projects": projects,
        "financing": records.table("financing_view", ids),
        "activities": packages,
        "contracts": contracts,
        "milestones": milestones,
        "warnings": found,
        "amendments": None,
        "dependencies": None,
        "history": None,
        "evidence": records.sources(),
        "widgets": {"indicators": ["activityCount", "contractValue", "activeWarnings", "disbursedUsd"],
                    "groupBy": ["project", "country", "region", "sector", "procurementMethod"], "saved": []},
        "coverage": [{"item": k, "status": "missing", "reason": v} for k, v in missing.items()],
    }
