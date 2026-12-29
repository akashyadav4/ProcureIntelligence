"""What the progress reports, restructuring papers and loan records say over time."""
from __future__ import annotations

import re
from datetime import date, timedelta

from procintel.portfolio import plans, records

HISTORY_MONTHS = 6


def key(name: str) -> str:
    """The same indicator across reports, whose wording changes in punctuation and case."""
    return re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")[:90]


def indicators(project_id: str, report_no: int | None = None) -> list[dict]:
    """The indicators of one report (the latest by default). `met` compares with the end target in the right direction."""
    return _indicators(records.table("result_indicator", [project_id]), report_no)


def indicators_of(project_ids: list[str]) -> list[dict]:
    """The latest indicators of several projects, each with its projectId."""
    own = _by_project(records.table("result_indicator", project_ids))
    return [{**i, "projectId": pid} for pid in project_ids for i in _indicators(own.get(pid, []))]


def _by_project(rows: list[dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for r in rows:
        out.setdefault(r["project_id"], []).append(r)
    return out


def _indicators(rows: list[dict], report_no: int | None = None) -> list[dict]:
    if not rows:
        return []
    wanted = report_no or max(r["report_no"] for r in rows)
    out = []
    for r in sorted((r for r in rows if r["report_no"] == wanted), key=lambda r: r["indicator_no"]):
        rising = r["target"] is not None and r["baseline"] is not None and r["target"] >= r["baseline"]
        span = (r["target"] - r["baseline"]) if r["target"] is not None and r["baseline"] is not None else None
        out.append({"indicatorId": key(r["name"]), "name": r["name"], "level": r["level"], "component": r["component"],
                    "unit": r["unit"], "baseline": r["baseline"], "planned": r["target"], "plannedFor": r["target_on"],
                    "actual": r["actual"], "actualOn": r["actual_on"],
                    "percentOfPlannedChange": round(100 * (r["actual"] - r["baseline"]) / span, 1) if span and r["actual"] is not None else None,
                    "met": None if span is None or r["actual"] is None else
                    (r["actual"] >= r["target"] if rising else r["actual"] <= r["target"]),
                    "comment": r["comment"], "reportNo": r["report_no"], "reportedOn": r["reported_on"],
                    "evidenceId": r["doc_id"], "evidencePage": r["pdf_page"]})
    return out


def reports(project_id: str) -> list[dict]:
    """One entry per progress report, oldest first: its ratings and the value of each indicator."""
    out: dict[int, dict] = {}
    for table in ("project_rating", "result_indicator"):
        for r in records.table(table, [project_id]):
            entry = out.setdefault(r["report_no"], {"reportNo": r["report_no"], "reportedOn": r["reported_on"],
                                                    "evidenceId": r["doc_id"], "ratings": {}, "indicators": {}})
            if table == "project_rating":
                entry["ratings"][r["rating"]] = r["value"]
            else:
                entry["indicators"][key(r["name"])] = r["actual"]
    return [out[n] for n in sorted(out)]


def changes(project_ids: list[str]) -> list[dict]:
    return [{"changeId": f"{c['project_id']}:{c['change_type']}:{c['changed_on']}", "projectId": c["project_id"],
             "type": c["change_type"], "changedOn": c["changed_on"], "description": c["description"],
             "newClosingDate": c["new_closing_date"], "dateBasis": "approval date" if c["change_type"] == "restructuring" else
             "first progress report that shows it", "evidenceId": c["doc_id"]}
            for c in sorted(records.table("project_change", project_ids), key=lambda c: c["changed_on"])]


def disbursement(project_ids: list[str]) -> list[dict]:
    """Planned and actual disbursement per project. They are compared at the end of the last finished fiscal year (30 June)
    for which both exist, because the plan is by year and says nothing about the months between."""
    balances = records.table("loan_balance", project_ids)
    expected = records.table("disbursement_plan", project_ids)
    out = []
    for pid in project_ids:
        own = [b for b in balances if b["project_id"] == pid]
        paid: dict[str, float] = {}
        for b in own:
            paid[b["period_end"]] = paid.get(b["period_end"], 0) + (b["disbursed_usd"] or 0)
        years = sorted((e for e in expected if e["project_id"] == pid), key=lambda e: e["fiscal_year"])
        original = revised = 0.0
        points = []
        for e in years:
            original, revised = original + (e["original_usd"] or 0), revised + (e["revised_usd"] or 0)
            end = f"{e['fiscal_year']}-06-30"
            points.append({"fiscalYear": e["fiscal_year"], "endsOn": end, "originalPlanUsd": round(original, 2),
                           "revisedPlanUsd": round(revised, 2), "actualUsd": paid.get(end), "evidenceId": e["doc_id"]})
        both = [p for p in points if p["actualUsd"] is not None]
        latest = max(paid, default=None)
        out.append({"projectId": pid, "currency": "USD", "actualToDateUsd": paid.get(latest), "asOf": latest,
                    "comparedOn": both[-1]["endsOn"] if both else None,
                    "plannedUsd": both[-1]["revisedPlanUsd"] if both else None,
                    "originalPlannedUsd": both[-1]["originalPlanUsd"] if both else None,
                    "actualUsd": both[-1]["actualUsd"] if both else None, "byFiscalYear": points})
    return out


def _month_ends(today: date) -> list[str]:
    out, day = [], today.replace(day=1) - timedelta(days=1)
    for _ in range(HISTORY_MONTHS):
        out.append(day.isoformat())
        day = day.replace(day=1) - timedelta(days=1)
    return out[::-1]


def history(project_ids: list[str], activities: list[dict], steps: list[dict], contracts: list[dict], today: date) -> list[dict]:
    """The last six month ends. Delays are counted only over activities whose plan was published on or after that date: an
    older plan cannot say what was late then. With none, the counts are null."""
    paid: dict[str, float] = {}
    for b in records.table("loan_balance", project_ids):
        paid[b["period_end"]] = paid.get(b["period_end"], 0) + (b["disbursed_usd"] or 0)
    chosen = {c["contract_id"] for c in contracts}
    out = []
    for day in _month_ends(today):
        covered = {k["package_id"] for k in activities
                   if k["plan_published_on"] and k["plan_published_on"] >= day and k["plan_status"] not in plans.CLOSED}
        late = [m for m in steps if m["packageId"] in covered and m["plannedOn"] and m["plannedOn"] < day
                and (m["actualOn"] >= day if m["actualOn"] else m["status"] in ("overdue", "due_since_plan"))]
        covered_contracts = {c["contract_id"] for c in contracts if c["package_id"] in covered}
        out.append({"date": day, "monitoredActivities": len(covered) or None,
                    "delayedActivities": len({m["packageId"] for m in late if m["obligation"] == "procurement"}) if covered else None,
                    "monitoredContracts": len(covered_contracts) or None,
                    "delayedContracts": len({c for m in late for c in m["contractIds"]} & chosen) if covered_contracts else None,
                    "actualDisbursementUsd": paid.get(day), "plannedDisbursementUsd": None,
                    "coverage": {"activitiesWithAPlanThatRecent": len(covered), "activitiesInScope": len(activities)},
                    "basis": "worked out from dated records: procurement plans and monthly loan balances"})
    return out
