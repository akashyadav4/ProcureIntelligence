"""Step 3, clear the Procurement Plan: link each plan row to the PPSD contract it carries out, then check the plan against the PPSD (R-20 to R-26)
and against itself and comparable packages (R-28 date logic, R-29 benchmark).

The plan row comes from the caller (the page reads the Bank's published plan); nothing here fetches it. A row that is not linked to a PPSD contract gets
`not_checkable` for the rules that compare the two, with the reason.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timezone

from procintel.journey import findings, methods, ppsd, step_state, store, thresholds
from procintel.journey.findings import make

store.register("""CREATE TABLE IF NOT EXISTS plan_link (package_id VARCHAR, plan_row_id VARCHAR, ppsd_contract_id VARCHAR, confirmed_by VARCHAR, confirmed_at TIMESTAMP)""")

STEP = 3
COST_TOLERANCE = 0.10
DATE_ORDER = ("notice", "bidOpening", "evaluationReport", "award", "contractSigning")
DATE_WORDS = {"notice": "notice", "bidOpening": "bid opening", "evaluationReport": "evaluation report", "award": "award", "contractSigning": "contract signing"}
_STOP = {"of", "the", "and", "for", "to", "in", "a", "an", "supply", "provision"}   # "supply" stays out of the overlap: it names the kind, not the item


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", (text or "").lower()) if t not in _STOP}


def propose_links(plan_rows: list[dict], ppsd_contracts: list[dict]) -> list[dict]:
    """The best PPSD contract for each plan row by title word overlap plus a cost within 25%; a proposal only, never a confirmed link."""
    out = []
    for r in plan_rows:
        best, best_score = None, 0.0
        for c in ppsd_contracts:
            a, b = _tokens(r.get("title", "")), _tokens(c.get("title", ""))
            score = len(a & b) / len(a | b) if a | b else 0.0
            x, y = r.get("estimatedCostUsd"), c.get("estimatedCostUsd")
            if score and x and y and abs(x - y) / y <= 0.25:
                score += 0.2
            if score > best_score:
                best, best_score = c, score
        if best and best_score >= 0.3:
            out.append({"planRowId": r["id"], "ppsdContractId": best["id"], "score": round(best_score, 3)})
    return out


def confirm_link(package_id: str, plan_row_id: str, ppsd_contract_id: str | None, user: str | None) -> None:
    con = store.connect()
    try:
        con.execute("DELETE FROM plan_link WHERE package_id = ? AND plan_row_id = ?", [package_id, plan_row_id])
        if ppsd_contract_id:
            con.execute("INSERT INTO plan_link VALUES (?, ?, ?, ?, ?)",
                        [package_id, plan_row_id, ppsd_contract_id, user, datetime.now(timezone.utc).replace(tzinfo=None)])
    finally:
        con.close()


def get_links(package_id: str) -> dict[str, dict]:
    con = store.connect()
    try:
        rows = con.execute("SELECT plan_row_id, ppsd_contract_id, confirmed_by, confirmed_at FROM plan_link WHERE package_id = ?", [package_id]).fetchall()
    finally:
        con.close()
    return {r: {"ppsdContractId": c, "confirmedBy": by, "confirmedAt": at.isoformat(timespec="seconds") + "Z"} for r, c, by, at in rows}


def unlinked_ppsd_contracts(project_id: str) -> list[dict]:
    """Contracts of the project's current PPSD that no package of the project links to a plan row (R-20, the other direction)."""
    record = ppsd.current(project_id)
    if not record:
        return []
    con = store.connect()
    try:
        linked = {r[0] for r in con.execute("SELECT ppsd_contract_id FROM plan_link WHERE package_id LIKE ?", [project_id + "/%"]).fetchall()}
    finally:
        con.close()
    return [{"id": c["id"], "title": c["title"]} for c in record["contracts"] if not c.get("lowValueLowRisk") and c["id"] not in linked]


def _day(v) -> date | None:
    try:
        return date.fromisoformat(str(v)[:10]) if v else None
    except ValueError:
        return None


def _months(a: date, b: date) -> int:
    return (b.year * 12 + b.month) - (a.year * 12 + a.month) + 1


def _norm(v) -> str | None:
    return str(v).strip().upper() if v else None


def run_plan_checks(package_id: str, plan_row: dict, today: date | None = None, stage_rows: list[dict] | None = None) -> list[dict]:
    today = today or date.today()
    project = step_state.project_of(package_id)
    row_id = plan_row["id"]
    record = ppsd.current(project)
    link = get_links(package_id).get(row_id)
    contract = next((c for c in (record or {}).get("contracts", []) if link and c["id"] == link["ppsdContractId"]), None)
    out: list[dict] = []

    def not_linked(rule: str) -> dict:
        return make(rule, "not_checkable", "The plan row is not linked to a PPSD contract, so it cannot be compared with the PPSD.", subject=row_id)

    if contract:
        out.append(make("R-20", "pass", f"Linked to the PPSD contract '{contract['title']}'.", {"ppsdContractId": contract["id"]}, subject=row_id))
    else:
        why = ("There is no PPSD record for the project." if not record else
               "The linked PPSD contract is from an older version of the PPSD; confirm the link again." if link else "The plan row is not linked to a PPSD contract.")
        out.append(make("R-20", "flag", why, {}, "Link the plan row to its PPSD contract.", row_id))

    if not contract:
        out += [not_linked(r) for r in ("R-21", "R-22", "R-23", "R-24", "R-25")]
    else:
        if (contract.get("justification") or "").strip():
            out.append(make("R-21", "pass", "The PPSD gives a reason for the selection method.", subject=row_id))
        else:
            out.append(make("R-21", "flag", "The PPSD does not justify the selection method for this contract; the plan's methods must be justified in it.", {},
                            "Add the justification to the PPSD.", row_id))
        for rule, label, plan_v, ppsd_v in (("R-22", "selection method", methods.code(plan_row.get("method")), methods.code(contract.get("selectionMethod"))),
                                            ("R-24", "competition type", _norm(plan_row.get("competition")), _norm(contract.get("competition")))):
            vals = {"plan": plan_v, "ppsd": ppsd_v, "planSource": plan_row.get("sourceText", ""), "ppsdSource": contract["sourceText"]}
            if not plan_v or not ppsd_v:
                out.append(make(rule, "not_checkable", f"The {label} is missing from the {'plan row' if not plan_v else 'PPSD contract'}.", vals, subject=row_id))
            elif plan_v == ppsd_v:
                out.append(make(rule, "pass", f"The plan's {label} matches the PPSD.", vals, subject=row_id))
            else:
                out.append(make(rule, "flag", f"The plan says {plan_v}; the PPSD says {ppsd_v}.", vals, "Change the plan or update the PPSD.", row_id))
        out.append(_review_type(plan_row, contract, record, row_id))
        plan_cost, ppsd_cost = plan_row.get("estimatedCostUsd"), contract.get("estimatedCostUsd")
        vals = {"plan": plan_cost, "ppsd": ppsd_cost, "tolerance": COST_TOLERANCE}
        if not plan_cost or not ppsd_cost:
            out.append(make("R-25", "not_checkable", "An estimated cost is missing from the plan row or the PPSD contract.", vals, subject=row_id))
        else:
            gap = abs(plan_cost - ppsd_cost) / ppsd_cost
            out.append(make("R-25", "pass" if gap <= COST_TOLERANCE else "flag",
                            f"The plan estimate differs from the PPSD by {gap * 100:.1f}% (tolerance {COST_TOLERANCE * 100:.0f}%).", {**vals, "gap": round(gap, 4)},
                            "" if gap <= COST_TOLERANCE else "Check which estimate is current.", row_id))

    out.append(_horizon(plan_row, today, row_id))
    out.append(_date_logic(plan_row.get("plannedDates") or {}, row_id))
    out.append(_benchmark(plan_row.get("plannedDates") or {}, stage_rows, row_id))
    return findings.replace("package", package_id, STEP, out)


def _review_type(plan_row: dict, contract: dict, record: dict, row_id: str) -> dict:
    plan_rt = (plan_row.get("reviewType") or "").strip().lower() or None
    if plan_rt not in ("prior", "post"):
        return make("R-23", "not_checkable", "The plan row does not state its review type (prior or post).", subject=row_id)
    risk = contract.get("riskRating") or (record.get("overallRiskRating") or {}).get("value")
    r02 = thresholds.prior_review(contract["category"], contract.get("estimatedCostUsd"), risk)
    problems, vals = [], {"plan": plan_rt, "ppsd": contract.get("bankOversight"), "priorReviewRule": r02["result"]}
    if contract.get("bankOversight") and contract["bankOversight"] != plan_rt:
        problems.append(f"the plan says {plan_rt} review; the PPSD says {contract['bankOversight']}")
    if plan_rt == "post" and r02["result"] == "flag":
        problems.append("the contract is at or above the Bank prior review threshold, so post review contradicts R-02")
    if problems:
        return make("R-23", "flag", "Review type: " + "; ".join(problems) + ".", vals, "Correct the plan or the PPSD.", row_id)
    if not contract.get("bankOversight") and r02["result"] == "not_checkable":
        return make("R-23", "not_checkable", "The PPSD does not state a review type and the prior review threshold could not be checked (" + r02["message"].rstrip(".") + "), so the plan's review type cannot be confirmed.", vals, subject=row_id)
    return make("R-23", "pass", "The review type is consistent.", vals, subject=row_id)


def _horizon(plan_row: dict, today: date, row_id: str) -> dict:
    a, b, made = _day(plan_row.get("periodFrom")), _day(plan_row.get("periodTo")), _day(plan_row.get("planDate"))
    update = plan_row.get("planVersion") == "update"   # the 18 months are asked of the initial plan only
    if not made or not (update or (a and b)):
        return make("R-26", "not_checkable", "The plan's period covered and its date are needed to check the 18-month horizon and the plan's age.", subject=row_id)
    problems, months = [], _months(a, b) if a and b else None
    if months is not None and months < 18 and not update:
        problems.append(f"the plan covers {months} months; the initial plan normally covers at least the first 18 months")
    if made < today.replace(year=today.year - 1, day=28 if (today.month, today.day) == (2, 29) else today.day):
        problems.append(f"the plan is dated {made.isoformat()}, more than 12 months ago; updates go to the Bank at least annually")
    return make("R-26", "flag" if problems else "pass", ("Plan: " + "; ".join(problems) + ".") if problems else "This update of the plan is current." if update else f"The plan covers {months} months and is current.",
                {"months": months, "planDate": made.isoformat()}, "Update the plan." if problems else "", row_id)


def _date_logic(dates: dict, row_id: str) -> dict:
    given = [(k, _day(dates.get(k))) for k in DATE_ORDER if _day(dates.get(k))]
    if len(given) < 2:
        return make("R-28", "not_checkable", "Fewer than two planned dates are given, so their order cannot be checked.", subject=row_id)
    for (ka, da), (kb, db) in zip(given, given[1:]):
        if db < da:
            return make("R-28", "flag", f"Planned {DATE_WORDS[kb]} ({db.isoformat()}) is before planned {DATE_WORDS[ka]} ({da.isoformat()}).", {ka: da.isoformat(), kb: db.isoformat()},
                        "Correct the dates.", row_id)
    return make("R-28", "pass", "The planned dates are in order.", {k: d.isoformat() for k, d in given}, subject=row_id)


def _benchmark(dates: dict, stage_rows: list[dict] | None, row_id: str) -> dict:
    start, award = _day(dates.get("notice")), _day(dates.get("award"))
    end = award or _day(dates.get("evaluationReport"))   # published plans date the recommendation for award, not the award
    if not (start and end):
        return make("R-29", "not_checkable", "The planned notice and award (or evaluation report) dates are needed to compare with comparable packages.", subject=row_id)
    if end < start:
        return make("R-29", "not_checkable", f"The planned {'award' if award else 'evaluation report'} is before the planned notice, so the time cannot be compared. Correct the dates.", subject=row_id)
    row = next((s for s in stage_rows or [] if s["key"] == "bidding"), None)
    if not row or not row.get("n") or row.get("median") is None:
        return make("R-29", "not_checkable", "Fewer than 10 comparable packages have this stage timed, so there is no benchmark.", subject=row_id)
    days = (end - start).days
    vals = {"plannedDays": days, "medianDays": round(row["median"]), "p90Days": round(row["p90"]), "n": row["n"], "scope": row["scope"]}
    fast = days < row["median"]
    return make("R-29", "flag" if fast else "pass",
                f"The plan gives {days} days from notice to {'award' if award else 'the evaluation report and recommendation for award'}. Comparable packages ({row['scope']}, {row['n']} of them) took a median of {vals['medianDays']} days to award "
                f"and 9 in 10 finished within {vals['p90Days']}." + (" The plan is faster than the typical package." if fast else ""),
                vals, "Check that the plan's dates are realistic." if fast else "", row_id)


def stage_rows(package_id: str) -> list[dict] | None:
    """The stage benchmark rows (median, p90, n per stage) for the package's group and method; None when the package or the data is not there."""
    try:
        from procintel.api.state import state
        from procintel.monitoring import views
        from procintel.prediction import stages
        base = views.package(package_id)
        return stages.for_package(state().stage_stats, base["procGroup"], base["methodCode"]) if base else None
    except Exception:   # no data yet or an unknown package: the benchmark says it cannot be checked
        return None
