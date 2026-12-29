"""What the map searches and counts, worked out once when the data is loaded.

The rules that join packages with plans, relate them to places and raise warnings are written in Python and read one project
at a time. Running them on every request would mean reading every project, so the sync runs them once and stores the result in
tables named map_*. Nothing in them depends on today: a warning is stored with the days on which it is active.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path

from procintel.core import db
from procintel.geospatial import filters, places
from procintel.portfolio import plans, progress, records, rules
from procintel.projects import catalog

BATCH = 200              # projects worked out at a time
OPTIONS = 200            # values listed per filter
FOREVER = "9999-12-31"
LATER = date(9000, 1, 1)     # a day after every date in the data
TABLES = {
    "map_project": {"project_id": "VARCHAR", "name": "VARCHAR", "sector": "VARCHAR", "status": "VARCHAR", "country_code": "VARCHAR",
                    "country_name": "VARCHAR", "region": "VARCHAR", "commitment_usd": "DOUBLE", "themes": "VARCHAR[]"},
    "map_package": {"package_id": "VARCHAR", "project_id": "VARCHAR", "name": "VARCHAR", "description": "VARCHAR", "stage": "VARCHAR",
                    "category": "VARCHAR", "method": "VARCHAR", "agency": "VARCHAR", "awarded_usd": "DOUBLE", "estimated_usd": "DOUBLE",
                    "signed_on": "VARCHAR", "first_notice_on": "VARCHAR", "places": "VARCHAR[]", "record": "VARCHAR"},
    "map_link": {"package_id": "VARCHAR", "project_id": "VARCHAR", "location_id": "VARCHAR", "record": "VARCHAR"},
    "map_warning": {"warning_id": "VARCHAR", "project_id": "VARCHAR", "package_id": "VARCHAR", "severity": "VARCHAR",
                    "raised_on": "VARCHAR", "active_from": "VARCHAR", "active_until": "VARCHAR", "record": "VARCHAR"},
    "map_report": {"project_id": "VARCHAR", "report_no": "INTEGER", "reported_on": "VARCHAR", "status": "VARCHAR"},
}


def build(path: Path, work: Path) -> None:
    """Add the map tables to a serving store. `work` is a folder for temporary files."""
    con = db.connect(path)
    try:
        with db.using(path):
            for name, columns in TABLES.items():
                con.execute(f"CREATE OR REPLACE TABLE {name} ({', '.join(f'{c} {t}' for c, t in columns.items())})")
            projects = catalog.list_projects(limit=10**9)["projects"]
            for start in range(0, len(projects), BATCH):
                for name, rows in _rows(projects[start:start + BATCH]).items():
                    _insert(con, name, rows, work / "map.jsonl")
            con.execute("CREATE OR REPLACE TABLE map_meta (name VARCHAR, value VARCHAR)")
            for name, value in (("sources", records.sources()), ("options", _options(con))):
                con.execute("INSERT INTO map_meta VALUES (?, ?)", [name, json.dumps(value)])
    finally:
        con.close()


def _insert(con, name: str, rows: list[dict], file: Path) -> None:
    if not rows:
        return
    file.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    columns = ", ".join(f"{c}: '{t}'" for c, t in TABLES[name].items())
    con.execute(f"INSERT INTO {name} SELECT {', '.join(TABLES[name])} FROM read_json(?, format='newline_delimited', "
                f"maximum_object_size=67108864, columns={{{columns}}})", [str(file)])


def _rows(projects: list[dict]) -> dict[str, list[dict]]:
    ids = [p["projectId"] for p in projects]
    packages = plans.activities(ids)
    contracts = records.table("contract_view", ids)
    locations = records.table("location_view", ids)
    links = places.relationships(packages, locations)
    name_of = {x["location_id"]: x["name"].lower() for x in locations}
    near: dict[str, set] = {}
    for x in links:
        name = name_of[x["toId"]]
        near.setdefault(x["fromId"], set()).update((name, places.short(name)))
    project_of = {k["package_id"]: k["project_id"] for k in packages}
    reports: dict[tuple, dict] = {}
    for r in records.table("project_rating", ids) + records.table("result_indicator", ids):
        entry = reports.setdefault((r["project_id"], r["report_no"]), {
            "project_id": r["project_id"], "report_no": r["report_no"], "reported_on": r["reported_on"], "status": None})
        if r.get("rating") == "implementation_progress":
            entry["status"] = r["value"]
    return {
        "map_project": [{"project_id": p["projectId"], "name": p["name"], "sector": p["sector"], "status": p["status"],
                         "country_code": (p["country"] or {}).get("code"), "country_name": (p["country"] or {}).get("name"),
                         "region": (p["country"] or {}).get("region"), "commitment_usd": p["commitmentUsd"],
                         "themes": [t["name"] for t in p["themes"]]} for p in projects],
        "map_package": [{"package_id": k["package_id"], "project_id": k["project_id"], "name": k["description"] or k["reference"],
                         "description": k["description"], "stage": k["status"], "category": k["category"], "method": k["method_code"],
                         "agency": k["agency"], "awarded_usd": k["contract_value_usd"], "estimated_usd": k["estimated_usd"],
                         "signed_on": k["signed_on"], "first_notice_on": k["first_notice_on"],
                         "places": sorted(near.get(k["package_id"], ())), "record": json.dumps(k)} for k in packages],
        "map_link": [{"package_id": x["fromId"], "project_id": project_of[x["fromId"]], "location_id": x["toId"],
                      "record": json.dumps(x)} for x in links],
        "map_warning": _warnings(projects, packages, contracts, ids),
        "map_report": list(reports.values()),
    }


def _warnings(projects: list[dict], packages: list[dict], contracts: list[dict], ids: list[str]) -> list[dict]:
    """Every warning the rules can raise from this data, with its first and last day."""
    closing = {p["projectId"]: p["closingDate"] for p in projects}
    found = rules.warnings(projects, packages, LATER, plans.milestones(packages, contracts, LATER), progress.indicators_of(ids))
    # a project that closes soon is one before its closing date, so that rule is asked on the closing date itself
    for p in projects:
        if p["closingDate"]:
            found += rules.warnings([p], [], date.fromisoformat(p["closingDate"]))
    out = []
    for w in found:
        end = closing[w["projectId"]]
        first = (date.fromisoformat(end) + timedelta(days=1)).isoformat() if w["rule"] == "target_not_reached" else w["raisedOn"]
        out.append({"warning_id": w["warningId"], "project_id": w["projectId"], "package_id": w["packageId"], "severity": w["severity"],
                    "raised_on": w["raisedOn"], "active_from": first,
                    "active_until": end if w["rule"] == "closing_date_near" else FOREVER, "record": json.dumps(w)})
    return out


def _options(con) -> dict:
    """The values each filter offers. Long lists are cut and named under `truncated`; search those with q instead."""
    def values(sql: str) -> list:
        return [r[0] for r in con.execute(f"SELECT DISTINCT v FROM ({sql}) t(v) WHERE v IS NOT NULL AND v <> '' ORDER BY v "
                                          f"LIMIT {OPTIONS + 1}").fetchall()]
    out = {name: values(sql) for name, sql in {
        "region": "SELECT region FROM map_project", "country": "SELECT country_code FROM map_project",
        "project": "SELECT project_id FROM map_project", "sector": "SELECT sector FROM map_project",
        "theme": "SELECT unnest(themes) FROM map_project", "projectStatus": "SELECT status FROM map_project",
        "stage": "SELECT stage FROM map_package", "category": "SELECT category FROM map_package",
        "method": "SELECT method FROM map_package", "agency": "SELECT agency FROM map_package",
        "place": "SELECT name FROM location_view", "precision": "SELECT precision FROM location_view"}.items()}
    low, high = con.execute(f"SELECT min({filters.VALUE}), max({filters.VALUE}) FROM map_package k").fetchone()
    return {**{name: found[:OPTIONS] for name, found in out.items()}, "severity": list(rules.ORDER),
            "valueUsd": {"min": low, "max": high} if low is not None else None,
            "truncated": [name for name, found in out.items() if len(found) > OPTIONS]}
