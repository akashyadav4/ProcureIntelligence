"""Reading the project list and one project from the serving store (table project_profile)."""
from __future__ import annotations

from datetime import date

from procintel.core import db

PROJECT_URL = "https://projects.worldbank.org/en/projects-operations/project-detail/{}"
_COLUMNS = ["project_id", "name", "country_code", "country_name", "region", "sector", "lending_instrument",
            "commitment_usd", "approval_date", "closing_date", "status", "implementing_agency"]
_SELECT = "SELECT " + ", ".join(f"{c}::VARCHAR AS {c}" if c.endswith("_date") else c for c in _COLUMNS) + " FROM "
# a progress report can carry a later closing date than the project record, which lags behind extensions
_PROFILE = """(SELECT p.* REPLACE (greatest(p.closing_date, c.extended_to) AS closing_date) FROM project_profile p LEFT JOIN
    (SELECT project_id, max(new_closing_date) AS extended_to FROM project_change GROUP BY project_id) c USING (project_id))"""


def _project(row: tuple, today: str) -> dict:
    r = dict(zip(_COLUMNS, row))
    closing = r["closing_date"]
    return {
        "projectId": r["project_id"], "name": r["name"],
        "country": {"code": r["country_code"], "name": r["country_name"], "region": r["region"]} if r["country_code"] else None,
        "sector": r["sector"], "lendingInstrument": r["lending_instrument"], "commitmentUsd": r["commitment_usd"],
        "approvedOn": r["approval_date"], "closingDate": closing, "status": r["status"],
        "openToday": None if closing is None else closing >= today,   # ISO dates compare as text
        "implementingAgency": r["implementing_agency"], "projectUrl": PROJECT_URL.format(r["project_id"]),
    }


def _query(where: list[str], params: list, today: date | None) -> list[dict]:
    today_iso = (today or date.today()).isoformat()
    sql = _SELECT + _PROFILE + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY approval_date DESC NULLS LAST, project_id"
    con = db.connect(read_only=True)
    try:
        found = [_project(r, today_iso) for r in con.execute(sql, params).fetchall()]
        _add_details(con, found)
        return found
    finally:
        con.close()


def _add_details(con, projects: list[dict]) -> None:
    """Themes and team lead names, where those tables are loaded."""
    by_id = {p["projectId"]: p for p in projects}
    for p in projects:
        p["themes"], p["teamLeads"] = [], []
    loaded = {r[0] for r in con.execute("SELECT table_name FROM duckdb_tables()").fetchall()}
    # all projects, or only those asked for: a page must not read the themes of every project
    chosen, ids = ("", []) if len(by_id) > 1000 else (f"WHERE project_id IN ({', '.join('?' for _ in by_id) or 'NULL'}) ", list(by_id))
    if "project_theme" in loaded:
        for pid, name, level, share in con.execute(f"SELECT project_id, name, level, share_percent FROM project_theme {chosen}"
                                                   "ORDER BY project_id, level, share_percent DESC, name", ids).fetchall():
            if pid in by_id:
                by_id[pid]["themes"].append({"name": name, "level": level, "sharePercent": share})
    if "project_team" in loaded:
        for pid, name in con.execute(f"SELECT project_id, name FROM project_team {chosen}ORDER BY project_id, member_no", ids).fetchall():
            if pid in by_id:
                by_id[pid]["teamLeads"].append(name)


def list_projects(q: str | None = None, country: str | None = None, active: bool | None = None,
                  limit: int = 50, offset: int = 0, today: date | None = None, only: set[str] | None = None) -> dict:
    """A page of projects, newest approval first. Projects with no closing date match neither value of `active`."""
    where, params = [], []
    if q:
        where.append("(lower(name) LIKE ? OR lower(project_id) LIKE ?)")
        params += [f"%{q.strip().lower()}%"] * 2
    if country:
        where.append("country_code = ?")
        params.append(country.strip().upper())
    if active is not None:
        where.append("closing_date >= ?" if active else "closing_date < ?")
        params.append((today or date.today()).isoformat())
    items = [p for p in _query(where, params, today) if only is None or p["projectId"] in only]
    return {"total": len(items), "limit": limit, "offset": offset, "projects": items[offset:offset + limit]}


def projects(project_ids: list[str], today: date | None = None) -> list[dict]:
    """These projects, in the order asked for."""
    if not project_ids:
        return []
    found = {p["projectId"]: p for p in _query([f"project_id IN ({', '.join('?' for _ in project_ids)})"], list(project_ids), today)}
    return [found[i] for i in project_ids if i in found]


def get_project(project_id: str, today: date | None = None) -> dict | None:
    rows = _query(["project_id = ?"], [project_id], today)
    return rows[0] if rows else None
