"""Warnings worked out by fixed rules from public records. A warning asks someone to look; it is not a finding or a
forecast. The thresholds are ours and have not been approved by a procurement specialist."""
from __future__ import annotations

from datetime import date, timedelta

NO_AWARD_DAYS = 180      # bids were due this long ago and no award is published
CLOSING_SOON_DAYS = 180
LATE_HIGH, LATE_MEDIUM = 365, 90     # days a milestone was late when its plan was published
ORDER = {"high": 0, "medium": 1, "low": 2}


def _warning(rule: str, project: str, title: str, reason: str, severity: str, raised: date, dimension: str = "schedule",
             package: str | None = None, contract: str | None = None, milestone: str | None = None, subject: str | None = None,
             evidence: str | None = None, step: str | None = None) -> dict:
    return {"warningId": f"{rule}:{subject or contract or package or project}", "rule": rule, "basis": "rule", "title": title,
            "reason": reason, "type": rule, "riskDimension": dimension, "severity": severity, "status": "active",
            "projectId": project, "packageId": package, "contractId": contract, "milestoneId": milestone, "owner": None,
            "raisedOn": raised.isoformat(), "resolvedOn": None, "reviewDueOn": None, "nextStep": step, "intervention": None,
            "evidenceId": evidence}


def _severity(days_late: int) -> str:
    return "high" if days_late >= LATE_HIGH else "medium" if days_late >= LATE_MEDIUM else "low"


def _late(milestones: list[dict]) -> list[dict]:
    """One warning per contract, or per activity for the first procurement step that is late. A missing completion date is
    never high: plans often leave it out for finished contracts."""
    out, seen = [], set()
    for m in sorted(milestones, key=lambda m: (m["packageId"], m["sequence"])):
        if m["status"] != "overdue":
            continue
        contract = m["obligation"] == "contract"
        if (m["packageId"], contract) in seen:
            continue
        seen.add((m["packageId"], contract))
        due = date.fromisoformat(m["plannedOn"])
        said = f"It was planned for {due} and the procurement plan published on {m['asOf']} shows no actual date."
        for contract_id in (m["contractIds"] or [None]) if contract else [None]:
            out.append(_warning(
                "completion_overdue" if contract else "milestone_overdue", m["projectId"],
                "Contract completion is overdue" if contract else f"{m['name']} is overdue",
                f"{said} The step may be finished and not recorded.",
                "medium" if contract and m["daysLate"] >= LATE_MEDIUM else _severity(m["daysLate"]), due + timedelta(days=1),
                package=m["packageId"], contract=contract_id, milestone=m["milestoneId"], evidence=m["evidenceId"],
                step="Ask the implementing agency for the actual or expected date."))
    return out


def _results(projects: list[dict], indicators: list[dict], today: date) -> list[dict]:
    """End targets not reached in the latest progress report, once the project's closing date has passed."""
    out = []
    for p in projects:
        if not p["closingDate"] or date.fromisoformat(p["closingDate"]) >= today:
            continue
        for i in indicators:
            if i["projectId"] == p["projectId"] and i["met"] is False:
                out.append(_warning(
                    "target_not_reached", p["projectId"], "End target not reached",
                    f"{i['name']}: {i['actual']:g} against a target of {i['planned']:g} in progress report {i['reportNo']}.",
                    "medium", date.fromisoformat(i["reportedOn"]), "implementation", subject=f"{p['projectId']}:{i['indicatorId']}",
                    evidence=i["evidenceId"], step="Check the final results in the completion report."))
    return out


def warnings(projects: list[dict], packages: list[dict], today: date, milestones: list[dict] | None = None,
             indicators: list[dict] | None = None) -> list[dict]:
    out = _late(milestones or []) + _results(projects, indicators or [], today)
    for p in projects:
        if not p["closingDate"]:
            continue
        closing = date.fromisoformat(p["closingDate"])
        if closing < today and p["status"] == "Active":
            out.append(_warning("closing_date_passed", p["projectId"], "Closing date has passed",
                                f"The reported closing date was {closing}, and the project is still listed as Active.",
                                "high", closing + timedelta(days=1), "implementation"))
        elif today <= closing <= today + timedelta(days=CLOSING_SOON_DAYS):
            out.append(_warning("closing_date_near", p["projectId"], "Project closes soon", f"Closing date {closing}.",
                                "medium", closing - timedelta(days=CLOSING_SOON_DAYS), "implementation"))
    for k in packages:
        if k["status"] in ("awarded", "cancelled") or not k["deadline_on"]:
            continue
        due = date.fromisoformat(k["deadline_on"])
        if (today - due).days > NO_AWARD_DAYS:
            out.append(_warning("no_award_published", k["project_id"], "No award published",
                                f"Bids were due on {due} and no award has been published. The award may exist and not be "
                                "linked or published.", "medium", due + timedelta(days=NO_AWARD_DAYS + 1),
                                package=k["package_id"]))
    return sorted(out, key=lambda w: (ORDER[w["severity"]], w["raisedOn"], w["warningId"]))
