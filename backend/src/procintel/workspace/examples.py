"""Example items for the sample data, so that a new install has something on every workspace screen.

Run by `python run.py sample` only, never by a sync of real data. A user who already has items or an assigned project is
left alone, and every example is named as one.
"""
from __future__ import annotations

import os
from datetime import date, timedelta

from procintel.core import paths
from procintel.geospatial import sources
from procintel.portfolio import store as assignments
from procintel.workspace import facts, items, plans, store, views
from procintel.workspace.models import (ArtifactCreate, BookmarkCreate, ComparisonCreate, ExtensionCreate, NoteCreate,
                                        PlanCreate, SourceItem, SourceLinkCreate, TaskCreate,
                                        WatchItemCreate)

PROJECT = "P156634"
KINDS = ("plan", "note", "task", "artifact", "bookmark", "watch_item", "saved_search", "data_view", "saved_query",
         "comparison", "extension")
SITES = b"name,latitude,longitude\nExample site A,-3.63,39.85\nExample site B,-4.04,39.67\n"      # made up


def users() -> list[str]:
    """The shared token, the first admin, and "local", which is the caller when sign-in is off."""
    return list(dict.fromkeys(["api-token", os.environ.get("PROCINTEL_ADMIN_USER", "").strip() or "admin", "local"]))


def add(user: str) -> bool:
    """Whether examples were added for this user."""
    if not facts.project(PROJECT):
        return False
    if not assignments.assigned(user, "project"):
        assignments.replace(user, "project", [PROJECT])
    if any(store.all_of(kind, user) for kind in KINDS):
        return False
    first, second = (plans.create(user, "planner", PlanCreate(sector="Water", country="KE", user_role="Procurement planner",
                                                              project_id=PROJECT, name=f"Example: {name}"))
                     for name in ("water treatment works", "supply of pipes"))
    plans.change(user, first["id"], str(first["version"]),
                 {"method": "RFB", "target_date": date.today() + timedelta(days=270), "step": "decide"})
    plan = first["id"]
    plans.add_sources(user, plan, SourceLinkCreate(section="market", items=[SourceItem(kind="supplier_share")]))
    items.add_note(user, NoteCreate(title="Example: note", body="Check how long past works tenders took.", plan_id=plan,
                                    project_id=PROJECT, tags=["example"]))
    items.add_task(user, TaskCreate(title="Example: confirm the estimate", plan_id=plan,
                                    due_date=date.today() + timedelta(days=14)))
    items.add_artifact(user, ArtifactCreate(name="Example: summary", kind="text", plan_id=plan, project_id=PROJECT,
                                            tags=["example"], text="An example of saved text."))
    contract = next(c for c in facts.contracts([PROJECT]) if c["organisation_id"])
    for target, ref in (("project", PROJECT), ("contract", contract["contract_id"]), ("supplier", contract["organisation_id"])):
        items.add_bookmark(user, BookmarkCreate(target_type=target, target_id=ref))
        items.add_watch(user, WatchItemCreate(target_type=target, target_id=ref))
    definition = {"dataset": "contracts", "measure": "amount_usd", "group_by": "method_code"}
    store.create("saved_search", user, {"name": "Example: water works", "query": {"q": "water works"}})
    store.create("data_view", user, {"name": "Example: value by method", "definition": definition, "display": "chart",
                                     "chart_type": "bar"})
    store.create("saved_query", user, {"name": "Example: contracts by method", "definition": definition})
    views.compare(user, ComparisonCreate(kind="plans", item_ids=[first["id"], second["id"]], name="Example: two plans"))
    views.add_extension(user, ExtensionCreate(type="data", name="Example: price list", visibility="only_me"))
    sources.add(user, "Example: two made-up sites", SITES, "sites.csv")
    return True


def main() -> None:
    paths.APP_DB.parent.mkdir(parents=True, exist_ok=True)
    added = [user for user in users() if add(user)]
    print(f"example items added for: {', '.join(added)}" if added else "example items: nothing to add")


if __name__ == "__main__":
    main()
