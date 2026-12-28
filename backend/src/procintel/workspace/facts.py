"""What the loaded public data says, for the workspace. No project, country or sector is named here."""
from __future__ import annotations

from procintel.portfolio import overview, records
from procintel.projects import catalog
from procintel.workspace.errors import invalid, no_data, not_found


def projects() -> list[dict]:
    return catalog.list_projects(limit=100_000)["projects"]


def project(project_id: str) -> dict | None:
    return catalog.get_project(project_id)


def mine(username: str) -> set[str]:
    """Projects the user leads or is assigned to."""
    return set(overview.scope(username, "ttl", None)[0])


def summary(p: dict) -> dict:
    return {"id": p["projectId"], "name": p["name"] or p["projectId"], "country": (p["country"] or {}).get("name") or "unknown",
            "sector": p["sector"] or "unknown", "status": p["status"] or "unknown"}


def in_country(country: str) -> list[dict]:
    wanted = country.strip().lower()
    return [p for p in projects() if p["country"]
            and wanted in ((p["country"]["code"] or "").lower(), (p["country"]["name"] or "").lower())]


def has_table(name: str) -> bool:
    return bool(records.rows("SELECT 1 AS n FROM duckdb_tables() WHERE table_name = ?", [name]))


def contracts(project_ids: list[str]) -> list[dict]:
    return records.table("contract_view", project_ids)


def packages(project_ids: list[str]) -> list[dict]:
    return records.table("package_view", project_ids)


def team(project_ids: list[str]) -> list[dict]:
    return records.table("project_team", project_ids) if has_table("project_team") else []


def title_of(target_type: str, target_id: str) -> str:
    """The name of a record someone bookmarks or watches; refuses what does not exist or is not loaded."""
    if target_type == "project":
        if found := project(target_id):
            return found["name"] or target_id
    elif target_type in ("contract", "supplier"):
        column = "contract_id" if target_type == "contract" else "organisation_id"
        found = records.rows(f"SELECT description, supplier_name FROM contract_view WHERE {column} = ? LIMIT 1", [target_id])
        if found:
            name = found[0]["description" if target_type == "contract" else "supplier_name"]
            return name or f"{target_type.title()} {target_id}"
    elif target_type == "document" and has_table("document"):
        if found := records.rows("SELECT title FROM document WHERE doc_id = ?", [target_id]):
            return found[0]["title"] or target_id
    else:
        raise no_data("target_type", f"{target_type} records are not loaded yet")
    raise not_found(target_type)


def check_project(project_id: str | None) -> None:
    if project_id and not project(project_id):
        raise invalid("project_id", "no such project")
