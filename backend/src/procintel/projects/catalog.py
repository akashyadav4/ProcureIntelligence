"""Reading the project list and one project from the data.

The facts come from the `project` and `country` tables. Dates are taken as UTC dates: the World Bank sends an approval
date as midnight UTC and a closing date as a plain date, and DuckDB shows a timestamp with a time zone in the session's
zone, so reading it with a plain ::DATE would give the day before on a machine west of UTC.

Package counts and "tracked" come from the Monitoring classification (procintel.monitoring), so a project here has
the same numbers as on the Monitoring screens. A project with no packages gets zeros.
"""
from __future__ import annotations

from datetime import date

from procintel.core import db
from procintel.insights.dashboard import PROJECT_URL
from procintel.monitoring import isr_ratings, status, views

# One row per project, with the dates as UTC dates. Aliased so a caller can filter and sort on the columns.
_FACTS = """
SELECT p.project_id AS project_id, p.name AS name, p.country_code AS country_code, c.name AS country_name,
       c.region AS region, NULLIF(p.sector, '') AS sector, p.lending_instrument AS lending_instrument,
       p.commitment_usd AS commitment_usd,
       CAST((p.board_approval AT TIME ZONE 'UTC')::DATE AS VARCHAR) AS approved_on,
       CAST((p.closing_date AT TIME ZONE 'UTC')::DATE AS VARCHAR) AS closing_date,
       p.status AS status, p.implementing_agency AS implementing_agency
FROM project p LEFT JOIN country c ON c.country_code = p.country_code
"""
_COLUMNS = ["project_id", "name", "country_code", "country_name", "region", "sector", "lending_instrument",
            "commitment_usd", "approved_on", "closing_date", "status", "implementing_agency"]

NO_PACKAGES = {"packages": {s: 0 for s in status.STATUSES}, "bidding": 0}


def procurement_by_project() -> dict[str, dict]:
    """project_id -> {"packages": count by status, "bidding": packages open for bids}, for projects that have packages."""
    classified = views._classified()
    return {pid: {"packages": {s: int(f["status"].eq(s).sum()) for s in status.STATUSES},
                  "bidding": int(f["phase"].eq("bidding").sum())}
            for pid, f in classified.groupby("project_id")}


def _facts(row: dict, procurement: dict, today: str) -> dict:
    """The fields the list and the single-project answer share."""
    closing = row["closing_date"]
    return {
        "projectId": row["project_id"], "name": row["name"],
        "country": {"code": row["country_code"], "name": row["country_name"], "region": row["region"]}
        if row["country_code"] else None,
        "sector": row["sector"], "lendingInstrument": row["lending_instrument"], "commitmentUsd": row["commitment_usd"],
        "approvedOn": row["approved_on"], "closingDate": closing, "status": row["status"],
        "openToday": None if closing is None else closing >= today,   # ISO dates compare as text
        "tracked": procurement["packages"]["active"] > 0,
    }


def _rows(con, where: str = "", params: list | None = None) -> list[dict]:
    sql = f"SELECT * FROM ({_FACTS}) t {where} ORDER BY approved_on DESC NULLS LAST, project_id"
    return [dict(zip(_COLUMNS, r)) for r in con.execute(sql, params or []).fetchall()]


def list_projects(q: str | None = None, country: str | None = None, active: bool | None = None,
                  tracked: bool | None = None, limit: int = 50, offset: int = 0, today: date | None = None) -> dict:
    """A page of projects, newest approval first.

    q         part of the name or the project id (any case)
    country   two-letter country code
    active    True: the closing date has not passed; False: it has; None: both. Projects with no closing date are in
              neither of the first two, since there is nothing to say about them.
    tracked   True: has active procurement packages; False: has none
    """
    today_iso = (today or date.today()).isoformat()
    where, params = [], []
    if q:
        where.append("(lower(name) LIKE ? OR lower(project_id) LIKE ?)")
        params += [f"%{q.strip().lower()}%"] * 2
    if country:
        where.append("country_code = ?")
        params.append(country.strip().upper())
    if active is not None:
        where.append("closing_date >= ?" if active else "closing_date < ?")
        params.append(today_iso)
    con = db.connect(read_only=True)
    try:
        rows = _rows(con, ("WHERE " + " AND ".join(where)) if where else "", params)
    finally:
        con.close()
    by_project = procurement_by_project()
    items = []
    for r in rows:
        counts = by_project.get(r["project_id"], NO_PACKAGES)
        items.append(_facts(r, counts, today_iso) | {"packages": counts["packages"]})
    if tracked is not None:
        items = [i for i in items if i["tracked"] == tracked]
    return {"total": len(items), "limit": limit, "offset": offset, "projects": items[offset:offset + limit]}


def project_documents(con, project_id: str) -> list[dict]:
    """The project's reports we hold, newest first, each with its links (null when we hold none). Also used by the package page."""
    return [{"docId": d, "type": t, "title": title, "date": when, "pdfUrl": pdf or None, "textUrl": txt or None}
            for d, t, title, when, pdf, txt in con.execute("""
        SELECT d.doc_id, d.doc_type, d.title, CAST((d.doc_date AT TIME ZONE 'UTC')::DATE AS VARCHAR), d.pdf_url, d.txt_url
        FROM documents d JOIN document_project dp USING (doc_id) WHERE dp.project_id = ?
        ORDER BY d.doc_date DESC NULLS LAST, d.doc_id""", [project_id]).fetchall()]


def get_project(project_id: str, include_packages: bool = False, today: date | None = None) -> dict | None:
    """One project, or None when there is no such project. include_packages adds every package with its forecast."""
    today_iso = (today or date.today()).isoformat()
    con = db.connect(read_only=True)
    try:
        rows = _rows(con, "WHERE project_id = ?", [project_id])
        if not rows:
            return None
        documents = project_documents(con, project_id)
    finally:
        con.close()
    row = rows[0]
    procurement = procurement_by_project().get(project_id, NO_PACKAGES)
    out = _facts(row, procurement, today_iso) | {
        "implementingAgency": row["implementing_agency"], "procurement": dict(procurement), "projectUrl": PROJECT_URL.format(project_id),
        "isr": isr_ratings.latest([project_id]).get(project_id), "documents": documents,
    }
    if include_packages:
        full = views.project(project_id)             # None for a project with no packages
        packages = full["packageList"] if full else []
        out["packageList"] = packages
        out["procurement"]["packagesWithWarnings"] = sum(1 for p in packages if p["warnings"])
    return out
