"""Plans and their four steps. A plan is the user's own record; the step data comes from the loaded public records, and
says what it cannot give. Nothing here is a model: no score, suggestion or check is made up."""
from __future__ import annotations

from collections import Counter
from datetime import date

from procintel.portfolio import records
from procintel.workspace import facts, store
from procintel.workspace.errors import Problem, invalid, no_data, unavailable
from procintel.workspace.models import PlanCreate, SectionUpdate, SourceLinkCreate

SECTIONS = {"scope": "Scope", "qualification": "Qualification", "evaluation": "Evaluation",
            "contract_terms": "Contract terms", "budget": "Budget"}
NO_SCORE = ("delay_risk", "There is no risk model yet.")


def view(plan: dict) -> dict:
    out = {k: plan.get(k) for k in ("id", "name", "country", "step", "status", "delay_risk", "target_date", "owner", "shared",
                                    "updated_at", "project_id", "sector", "category", "user_role", "method",
                                    "budget_status", "signed_at")}
    if out["category"] is None:
        del out["category"]     # optional in the specification: left out rather than sent as null
    months = None
    if plan["target_date"]:
        start, end = date.fromisoformat(plan["created_at"][:10]), date.fromisoformat(plan["target_date"])
        months = max(0, (end.year - start.year) * 12 + end.month - start.month)
    return {**out, "planned_duration_months": months,
            "unavailable": unavailable(NO_SCORE, ("budget_status", "No approved budget is loaded for a plan."))}


def brief(plan: dict) -> dict:
    return {k: plan[k] for k in ("id", "name", "country", "step", "status", "delay_risk", "target_date", "owner", "shared",
                                 "updated_at")}


def create(user: str, role: str, data: PlanCreate) -> dict:
    facts.check_project(data.project_id)
    project = facts.project(data.project_id) if data.project_id else None
    name = data.name or (project and project["name"]) or f"{data.sector} plan, {data.country}"
    return store.create("plan", user, {
        "name": name, "country": data.country, "sector": data.sector, "user_role": data.user_role,
        "project_id": data.project_id, "step": "understand", "status": "in_progress", "delay_risk": None,
        "target_date": None, "method": None, "category": None, "budget_status": "unknown", "signed_at": None,
        "owner": {"id": user, "name": user, "role": role}, "shared": False, "version": 1, "sections": {}, "sources": []})


def etag(version: int) -> str:
    return f'"{version}"'


def _match(given: str, version: int) -> None:
    if given.removeprefix("W/").strip('"') != str(version):
        raise Problem(412, "changed", "Changed by someone else. Reload and try again")


def _editable(plan: dict) -> None:
    if plan["status"] == "signed":
        raise Problem(409, "signed", "This plan is signed. Start a new version of its brief to change it")


def change(user: str, plan_id: str, if_match: str, changes: dict) -> dict:
    with store.locked():
        plan = store.get("plan", user, plan_id)
        _match(if_match, plan["version"])
        _editable(plan)
        for field in ("country", "sector", "step"):
            if field in changes and changes[field] is None:
                raise invalid(field, "cannot be null")
        if changes.get("target_date"):
            changes["target_date"] = changes["target_date"].isoformat()
        return store.update("plan", user, plan_id, {**changes, "version": plan["version"] + 1})


def section(plan: dict, section_id: str) -> dict:
    held = plan["sections"].get(section_id) or {"content": "", "complete": False, "version": 1, "updated_at": plan["created_at"]}
    return {"id": section_id, "title": SECTIONS[section_id], "complete": held["complete"], "content": held["content"],
            "etag": etag(held["version"]), "updated_at": held["updated_at"]}


def sections(user: str, plan_id: str) -> dict:
    plan = store.get("plan", user, plan_id)
    return {"items": [section(plan, s) for s in SECTIONS],
            "unavailable": unavailable(("templates", "No templates or checklists are loaded: the text is only what you write."))}


def save_section(user: str, plan_id: str, section_id: str, if_match: str, data: SectionUpdate) -> dict:
    with store.locked():
        plan = store.get("plan", user, plan_id)
        if section_id not in SECTIONS:
            raise Problem(404, "not_found", "No such section")
        _editable(plan)
        now = section(plan, section_id)
        version = int(now["etag"].strip('"'))
        _match(if_match, version)
        held = {"content": now["content"], "complete": now["complete"], "version": version + 1, "updated_at": store.now()}
        held.update(data.model_dump(exclude_unset=True, exclude_none=True))
        plan = store.update("plan", user, plan_id, {"sections": {**plan["sections"], section_id: held}})
    return section(plan, section_id)


def _scope(plan: dict) -> tuple[list[str], str]:
    """The loaded projects a plan is compared with: those of its country."""
    ids = [p["projectId"] for p in facts.in_country(plan["country"])]
    if ids:
        return ids, f"{len(ids)} loaded project(s) in {plan['country']}"
    return [], f"No loaded project is in {plan['country']}."


def _months(days: list[int]) -> dict | None:
    """The middle half of the durations, in months."""
    if not days:
        return None
    ordered = sorted(days)
    low, high = ordered[len(ordered) // 4], ordered[(len(ordered) * 3) // 4]
    return {"low": round(low / 30.44), "high": round(high / 30.44)}


def durations(packages: list[dict]) -> list[int]:
    out = []
    for p in packages:
        if p["first_notice_on"] and p["signed_on"] and p["signed_on"] >= p["first_notice_on"]:
            out.append((date.fromisoformat(p["signed_on"]) - date.fromisoformat(p["first_notice_on"])).days)
    return out


def market(user: str, plan_id: str) -> dict:
    ids, basis = _scope(store.get("plan", user, plan_id))
    contracts = [c for c in facts.contracts(ids) if c["organisation_id"]]
    suppliers: dict[str, dict] = {}
    for c in contracts:
        s = suppliers.setdefault(c["organisation_id"], {"supplier_id": c["organisation_id"], "name": c["supplier_name"],
                                                        "contract_count": 0, "amount": 0.0})
        s["contract_count"] += 1
        s["amount"] += c["amount_usd"] or 0
    total = sum(s["amount"] for s in suppliers.values())
    ranked = sorted(suppliers.values(), key=lambda s: (-s["amount"], s["supplier_id"]))
    packages = facts.packages(ids)
    methods = []
    for method in sorted({p["method_code"] for p in packages if p["method_code"]}):
        if duration := _months(durations([p for p in packages if p["method_code"] == method])):
            methods.append({"method": method, "typical_duration": duration, "average_bidders": None})
    newest = records.rows("SELECT strftime(max(_ingested_at), '%Y-%m-%d') AS d FROM contract_view")[0]["d"]
    return {
        "supplier_shares": [{"supplier_id": s["supplier_id"], "name": s["name"],
                             "share_percent": round(100 * s["amount"] / total, 1)} for s in ranked[:20]] if total else [],
        "reference_prices": [],
        "suppliers": [{"supplier_id": s["supplier_id"], "name": s["name"], "contract_count": s["contract_count"],
                       "debarment_status": None, "debarment_checked_at": None} for s in ranked[:50]],
        "method_results": methods, "data_as_of": newest, "basis": f"Contract awards and notices of {basis}",
        "unavailable": unavailable(("reference_prices", "No price source is loaded."),
                                   ("average_bidders", "Bids are not loaded."),
                                   ("debarment_status", "The debarment list is not loaded. Unknown is not clear."))}


def methods(user: str, plan_id: str) -> dict:
    ids, basis = _scope(store.get("plan", user, plan_id))
    counts = Counter(p["method_code"] for p in facts.packages(ids) if p["method_code"])
    total = sum(counts.values())
    return {"options": [{"method": m, "summary": f"Used in {n} of {total} packages with a recorded method ({basis}).",
                         "suggested": False} for m, n in sorted(counts.items(), key=lambda x: (-x[1], x[0]))],
            "claim_id": None,
            "unavailable": unavailable(("suggested", "No approved rules for choosing a method are loaded, so none is "
                                                     "suggested."))}


def timeline(user: str, plan_id: str) -> dict:
    plan = store.get("plan", user, plan_id)
    ids, basis = _scope(plan)
    packages = [p for p in facts.packages(ids) if not plan["method"] or p["method_code"] == plan["method"]]
    packages = [p for p in packages if durations([p])]
    planned, predicted = view(plan)["planned_duration_months"], _months(durations(packages))
    missing = [("claim_id", "Evidence records are not available yet.")]
    if planned is None:
        missing.append(("planned_months", "Set a target date on the plan."))
    verdict = None
    if not predicted:
        message = f"There are no finished procurements to compare with. {basis}"
        missing.append(("predicted", message))
    else:
        message = (f"The middle half of {len(packages)} procurements took {predicted['low']} to {predicted['high']} months "
                   f"from first notice to signature ({basis}). This is a record of past cases, not a forecast.")
        if planned is not None:
            verdict = "shorter_than_similar" if planned < predicted["low"] else \
                      "longer_than_similar" if planned > predicted["high"] else "in_line"
    return {"planned_months": planned, "predicted": predicted, "verdict": verdict, "message": message,
            "comparable_project_count": len({p["project_id"] for p in packages}), "claim_id": None,
            "unavailable": unavailable(*missing)}


def lessons(user: str, plan_id: str) -> dict:
    store.get("plan", user, plan_id)
    return {"items": [], "unavailable": unavailable(("lessons", "No lessons are loaded: project documents have not been "
                                                               "read for them."))}


def sources(user: str, plan_id: str) -> dict:
    return {"items": store.get("plan", user, plan_id)["sources"]}


def add_sources(user: str, plan_id: str, data: SourceLinkCreate) -> dict:
    with store.locked():
        held = store.get("plan", user, plan_id)["sources"]
        have, added = {(s["section"], s["kind"]) for s in held}, []
        for item in data.items:
            if item.kind == "answer":
                raise no_data("kind", "saved answers are not available yet")
            if item.kind == "reference_prices":
                raise no_data("kind", "no price source is loaded")
            if (data.section, item.kind) in have:
                raise Problem(409, "already_added", "This source is already on the plan")
            have.add((data.section, item.kind))
            added.append({"id": f"source-{len(held) + len(added) + 1}", "section": data.section, "kind": item.kind,
                          "answer_id": None, "added_at": store.now()})
        return {"items": store.update("plan", user, plan_id, {"sources": held + added})["sources"]}


def check(user: str, plan_id: str, kind: str, section_id: str | None = None) -> dict:
    """A check cannot run yet: it is recorded as failed, with the reason, so the caller can show why."""
    store.get("plan", user, plan_id)
    if section_id is not None and section_id not in SECTIONS:
        raise Problem(404, "not_found", "No such section")
    reason = "No templates or comparable plans are loaded, and no language model is set up."
    return store.create("check", user, {"type": kind, "subject_id": section_id or plan_id, "plan_id": plan_id,
                                        "status": "failed", "findings": [], "claim_id": None, "checked_at": store.now(),
                                        "unavailable": unavailable((f"{kind}_check", reason))})


def get_check(user: str, plan_id: str, check_id: str) -> dict:
    found = store.get("check", user, check_id)
    if found["plan_id"] != plan_id:
        raise Problem(404, "not_found", "No such check")
    return found


def suggestions(user: str, plan_id: str, section_id: str) -> dict:
    store.get("plan", user, plan_id)
    if section_id not in SECTIONS:
        raise Problem(404, "not_found", "No such section")
    return {"items": [], "unavailable": unavailable(("suggestions", "No approved wording is loaded."))}


def risks(user: str, plan_id: str) -> dict:
    plan = store.get("plan", user, plan_id)
    return {"subject_type": "plan", "subject_id": plan_id, "name": plan["name"], "overall": None, "parts": [],
            "claim_id": None, "scored_at": None,
            "unavailable": unavailable(("overall", "There is no risk model yet. No score is not low risk."))}


def experts(user: str, plan_id: str) -> dict:
    store.get("plan", user, plan_id)
    return {"items": [], "unavailable": unavailable(("experts", "No staff or community directory is loaded."))}
