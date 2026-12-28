"""The workspace home, risk and recommended actions, comparisons, teams and extensions."""
from __future__ import annotations

from statistics import median

from procintel.workspace import facts, plans, store
from procintel.workspace.errors import Problem, invalid, no_data, not_found, unavailable
from procintel.workspace.models import ComparisonCreate, ExtensionCreate

NO_ACTIONS = ("attention", "No rules for recommended actions are approved yet.")


def home(user: str) -> dict:
    mine = store.all_of("plan", user)
    notes = store.all_of("note", user)
    open_plans = [p for p in mine if p["status"] == "in_progress"]
    return {"continue_plan": plans.brief(open_plans[0]) if open_plans else None,
            "counts": {"active_plans": len(open_plans), "signed_plans": sum(p["status"] == "signed" for p in mine),
                       "notes": len(notes), "open_tasks": sum(t["status"] == "open" for t in store.all_of("task", user)),
                       "documents": 0, "saved_runs": 0, "extensions_being_checked": 0},
            "recent_notes": notes[:5], "attention": [],
            "unavailable": unavailable(NO_ACTIONS, ("documents", "Your own documents cannot be uploaded yet."),
                                       ("saved_runs", "Analyses and scenarios are not available yet."))}


def project_list(user: str, view: str, q: str | None) -> list[dict]:
    wanted = facts.mine(user) if view == "mine" else None
    found = [facts.summary(p) for p in facts.projects() if wanted is None or p["projectId"] in wanted]
    return [p for p in found if not q or q.lower() in f"{p['id']} {p['name']}".lower()]


def risks() -> dict:
    return {"items": [], "next_cursor": None,
            "unavailable": unavailable(("risk", "There is no risk model yet. No score is not low risk."))}


def recommendations() -> dict:
    return {"items": [], "next_cursor": None, "unavailable": unavailable(("recommendations", NO_ACTIONS[1]))}


def no_recommendation() -> Problem:
    return Problem(404, "not_found", "No such recommended action", NO_ACTIONS[1])


def _text(value) -> str:
    return "not known" if value is None or value == "" else str(value)


def compare(user: str, data: ComparisonCreate) -> dict:
    ids = list(dict.fromkeys(data.item_ids))
    if len(ids) < 2:
        raise invalid("item_ids", "name at least two different items")
    if data.kind == "scenarios":
        raise no_data("kind", "scenarios are not available yet")
    items, columns = [], []
    if data.kind == "projects":
        for i in ids:
            p = facts.project(i)
            if not p:
                raise invalid("item_ids", f"no such project: {i}")
            items.append({"id": i, "label": p["name"] or i})
            columns.append({"Country": (p["country"] or {}).get("name"), "Sector": p["sector"], "Status": p["status"],
                            "Commitment, US$": p["commitmentUsd"], "Approved": p["approvedOn"], "Closing date": p["closingDate"]})
    elif data.kind == "plans":
        for i in ids:
            p = store.get("plan", user, i)
            items.append({"id": i, "label": p["name"]})
            columns.append({"Country": p["country"], "Sector": p["sector"], "Method": p["method"], "Step": p["step"],
                            "Target date": p["target_date"], "Delay risk": p["delay_risk"]})
    else:
        every = [p["projectId"] for p in facts.projects()]
        contracts, packages = facts.contracts(every), facts.packages(every)
        for i in ids:
            if data.kind == "suppliers":
                own = [c for c in contracts if c["organisation_id"] == i]
                if not own:
                    raise invalid("item_ids", f"no such supplier: {i}")
                items.append({"id": i, "label": own[0]["supplier_name"] or i})
                columns.append({"Contracts": len(own), "Value, US$": round(sum(c["amount_usd"] or 0 for c in own), 2),
                                "Projects": len({c["project_id"] for c in own}),
                                "Last signed": max((c["signed_on"] for c in own if c["signed_on"]), default=None),
                                "On time": None, "Debarment": None})
            else:
                own = [p for p in packages if p["method_code"] == i]
                if not own:
                    raise invalid("item_ids", f"no package uses this method: {i}")
                items.append({"id": i, "label": i})
                days = plans.durations(own)
                columns.append({"Packages": len(own), "Signed": sum(1 for p in own if p["signed_on"]),
                                "Median days, notice to signature": median(days) if days else None,
                                "Average bidders": None})
    rows = [{"measure": m, "values": [_text(c[m]) for c in columns]} for m in columns[0]]
    return store.create("comparison", user, {"kind": data.kind, "name": data.name, "items": items, "rows": rows})


def _team(project_id: str, members: list[dict]) -> dict:
    found = facts.project(project_id)
    return {"id": f"team-{project_id}", "name": f"Project team: {(found and found['name']) or project_id}",
            "members": [{"id": f"{project_id}:{m['member_no']}", "name": m["name"], "role": m["role"]} for m in members]}


def teams(user: str) -> list[dict]:
    """The team of each project the user leads or is assigned to. Names and roles only."""
    ids = sorted(facts.mine(user))
    members: dict[str, list[dict]] = {}
    for m in facts.team(ids):
        members.setdefault(m["project_id"], []).append(m)
    return [_team(i, members[i]) for i in ids if i in members]


TEAM_LIMITS = unavailable(("user_teams", "These are the team leads in the public project records, not teams set up in PRISM."))


def team(user: str, team_id: str) -> dict:
    for t in teams(user):
        if t["id"] == team_id:
            return {**t, "unavailable": TEAM_LIMITS}
    raise not_found("team")


NO_CHECKS = "Uploaded files, connections and models cannot be read or checked yet."


def extension(record: dict) -> dict:
    return {**{k: record[k] for k in ("id", "type", "name", "purpose", "status", "in_catalog", "in_use", "owner",
                                      "document_id")}, "unavailable": unavailable(("checks", NO_CHECKS))}


def add_extension(user: str, data: ExtensionCreate) -> dict:
    if data.file_id or data.connection_id:
        raise no_data("file_id" if data.file_id else "connection_id", "file upload and connections are not available yet")
    if data.visibility != "only_me":
        raise no_data("visibility", "sharing with a team is not available yet")
    return extension(store.create("extension", user, {
        "type": data.type, "name": data.name, "purpose": data.purpose, "status": "needs_review", "in_catalog": False,
        "in_use": False, "owner": {"id": user, "name": user}, "document_id": None}))


def validation(user: str, extension_id: str) -> dict:
    store.get("extension", user, extension_id)
    return {"status": "failed", "quality": None, "complete_rows_percent": None, "matches_to_review": None, "accuracy": None,
            "regional_fairness": None, "safety": None, "unavailable": unavailable(("validation", NO_CHECKS))}


def matches(user: str, extension_id: str) -> dict:
    store.get("extension", user, extension_id)
    return {"items": [], "next_cursor": None, "unavailable": unavailable(("matches", NO_CHECKS))}


def no_match(user: str, extension_id: str) -> Problem:
    store.get("extension", user, extension_id)
    return Problem(404, "not_found", "No such match", NO_CHECKS)


def usage(user: str, extension_id: str) -> dict:
    store.get("extension", user, extension_id)
    return {"items": [], "unavailable": unavailable(("usage", "Plans, scenarios and reports cannot use an extension yet."))}
