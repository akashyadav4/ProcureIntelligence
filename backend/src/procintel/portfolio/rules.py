"""Warnings worked out by fixed rules from public records. A warning asks someone to look; it is not a finding or a
forecast. The thresholds are ours and have not been approved by a procurement specialist."""
from __future__ import annotations

from datetime import date, timedelta

NO_AWARD_DAYS = 180      # bids were due this long ago and no award is published
CLOSING_SOON_DAYS = 180


def _warning(rule: str, project: str, title: str, reason: str, severity: str, raised: date, dimension: str = "schedule",
             package: str | None = None) -> dict:
    return {"warningId": f"{rule}:{package or project}", "rule": rule, "basis": "rule", "title": title, "reason": reason,
            "type": rule, "riskDimension": dimension, "severity": severity, "status": "active", "projectId": project,
            "packageId": package, "contractId": None, "owner": None, "raisedOn": raised.isoformat(), "resolvedOn": None,
            "reviewDueOn": None, "intervention": None}


def warnings(projects: list[dict], packages: list[dict], today: date) -> list[dict]:
    out = []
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
        if k["status"] != "unknown" or not k["deadline_on"]:
            continue
        due = date.fromisoformat(k["deadline_on"])
        if (today - due).days > NO_AWARD_DAYS:
            out.append(_warning("no_award_published", k["project_id"], "No award published",
                                f"Bids were due on {due} and no award has been published. The award may exist and not be "
                                "linked or published.", "medium", due + timedelta(days=NO_AWARD_DAYS + 1),
                                package=k["package_id"]))
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(out, key=lambda w: (order[w["severity"]], w["raisedOn"], w["warningId"]))
