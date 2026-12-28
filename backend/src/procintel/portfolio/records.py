"""Reading the gold tables from the serving store as plain records, dates as "YYYY-MM-DD"."""
from __future__ import annotations

from datetime import date, datetime

from procintel.core import db


def rows(sql: str, params: list | None = None) -> list[dict]:
    con = db.connect(read_only=True)
    try:
        cursor = con.execute(sql, params or [])
        names = [d[0] for d in cursor.description]
        return [{k: (v.isoformat() if isinstance(v, date) and not isinstance(v, datetime) else v) for k, v in zip(names, r)}
                for r in cursor.fetchall()]
    finally:
        con.close()


def table(name: str, project_ids: list[str] | None = None) -> list[dict]:
    """Every row of a gold table, or those of the given projects. The standard columns are left out."""
    columns = "COLUMNS(lambda c: NOT starts_with(c, '_'))"
    if project_ids is None:
        return rows(f"SELECT {columns} FROM {name} ORDER BY ALL")
    if not project_ids:
        return []
    marks = ", ".join("?" for _ in project_ids)
    return rows(f"SELECT {columns} FROM {name} WHERE project_id IN ({marks}) ORDER BY ALL", project_ids)


def sources() -> list[dict]:
    """Where the loaded data came from and how fresh it is, one entry per source."""
    out = []
    for name in ("project_profile", "financing_view", "package_view", "contract_view", "location_view"):
        out += rows(f"SELECT _source AS sourceId, '{name}' AS dataset, count(*) AS records, "
                    f"strftime(max(_ingested_at), '%Y-%m-%d') AS retrievedOn FROM {name} GROUP BY _source ORDER BY 1")
    return out
