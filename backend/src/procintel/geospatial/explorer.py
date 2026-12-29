"""The map: totals first, then the records behind them page by page.

`overview` counts and groups; its size does not grow with the number of projects. `page` returns full records. Both read the
map_* tables of geospatial/index.py through one selection, so a total and its pages always agree.
"""
from __future__ import annotations

import json
from contextlib import contextmanager
from datetime import date

from procintel.core import db
from procintel.geospatial import filters
from procintel.portfolio import progress, records
from procintel.projects import catalog

SUBJECTS = ("projects", "countries", "regions", "packages", "suppliers", "locations", "events")
RECORDS = (*SUBJECTS, "contracts", "warnings", "relationships")
GRID = 24                # clusters across the shown width
LEGEND = 50              # values in the legend
REFERENCES = 100         # ids listed inside one record; the full list is a page of its own
HISTORY = 100            # past report dates listed
COLOURS = {"projects": ["sector", "projectStatus", "implementationStatus"], "countries": ["projects"], "regions": ["projects"],
           "packages": ["stage", "category", "method", "severity", "agency"], "suppliers": ["country"],
           "locations": ["implementationStatus", "precision"], "events": ["type"]}
SIZES = {"projects": ["commitmentUsd"], "countries": ["projects", "commitmentUsd"], "regions": ["projects"],
         "packages": ["valueUsd"], "suppliers": ["contractValueUsd"], "locations": ["packages"], "events": []}
PRESETS = [
    {"presetId": "portfolio", "name": "Portfolio", "subject": "projects", "colourBy": "sector", "sizeBy": "commitmentUsd",
     "layers": ["projects"], "rules": []},
    {"presetId": "ttl", "name": "Task team leader", "subject": "packages", "colourBy": "stage", "sizeBy": "valueUsd",
     "layers": ["projects", "locations"], "rules": [{"name": "Needs attention", "match": "all", "enabled": True, "conditions": [
         {"field": "severity", "op": "is", "value": ["high", "medium"]}]}]},
    {"presetId": "implementation", "name": "Works on the ground", "subject": "locations", "colourBy": "implementationStatus",
     "sizeBy": "packages", "layers": ["locations"], "rules": [{"name": "Works", "match": "all", "enabled": True, "conditions": [
         {"field": "category", "op": "is", "value": "Works"}]}]},
]


class Selection:
    """What passes the filters, as temporary tables on one connection: sel_project, sel_package, sel_location, sel_contract,
    sel_supplier, sel_event and sel_warning."""

    def __init__(self, con, wanted: dict | None, custom: list[dict] | None, bounds: tuple | None, as_of: str | None,
                 preset: str | None, today: date | None):
        self.con, self.bounds, self.as_of, self.today = con, bounds, as_of, today or date.today()
        self.preset = next((p for p in PRESETS if p["presetId"] == preset), None)
        self.panel = [{"field": f, "op": "is", "value": v} for f, v in (wanted or {}).items() if v not in (None, [], "")]
        self.rules = filters.check(self.preset["rules"] if self.preset else []) + filters.check(custom or [])
        active = filters.check([{"name": "Filters", "conditions": [_range(c) for c in self.panel]}] if self.panel else []) + self.rules
        where = filters.split(active)
        used = {c["field"] for r in active if r["enabled"] for c in r["conditions"]}
        self.by_package = bool(where["package"][0])
        self._projects(where, "severity" in used)
        self._related("place" in used)

    def rows(self, sql: str, params: list | None = None) -> list[tuple]:
        return self.con.execute(sql, params or []).fetchall()

    def one(self, sql: str, params: list | None = None) -> tuple:
        return self.con.execute(sql, params or []).fetchone()

    def _make(self, name: str, sql: str, params: list | None = None) -> None:
        self.con.execute(f"CREATE TEMP TABLE {name} AS {sql}", params or [])

    def _packages(self) -> tuple[str, list]:
        """At a past date: the notices published and contracts signed by then. An activity not yet signed has no known stage."""
        if not self.as_of:
            return "map_package", []
        return ("""(SELECT * REPLACE (CASE WHEN signed THEN stage ELSE 'unknown' END AS stage,
                      CASE WHEN signed THEN signed_on END AS signed_on, CASE WHEN signed THEN awarded_usd END AS awarded_usd)
                    FROM (SELECT *, coalesce(signed_on <= ?, false) AS signed FROM map_package)
                    WHERE signed OR first_notice_on <= ?)""", [self.as_of, self.as_of])

    def _projects(self, where: dict, with_severity: bool) -> None:
        day = self.today.isoformat()
        self.warned = "false" if self.as_of else f"w.active_from <= '{day}' AND w.active_until >= '{day}'"
        self._make("in_project", f"SELECT p.* FROM map_project p WHERE {where['project'][0] or 'true'}", where["project"][1])
        packages, params = self._packages()
        severities = (f"LEFT JOIN (SELECT package_id, list(DISTINCT severity) AS severities FROM map_warning w WHERE {self.warned} "
                      "GROUP BY package_id) s USING (package_id)") if with_severity else ""
        self._make("in_package", f"""SELECT k.package_id, k.project_id, k.name, k.stage, k.category, k.method, k.agency
            FROM (SELECT k.* {', s.severities' if with_severity else ''} FROM {packages} k {severities}) k
            JOIN in_project p USING (project_id) WHERE {where['package'][0] or 'true'}""", params + where["package"][1])
        box, limits = "true", []
        if self.bounds:
            west, south, east, north = self.bounds
            box, limits = "x.latitude BETWEEN ? AND ? AND x.longitude BETWEEN ? AND ?", [south, north, west, east]
        self._make("in_location", f"""SELECT x.location_id, x.project_id, x.name, x.latitude, x.longitude, x.precision
            FROM location_view x JOIN in_project p USING (project_id) WHERE {where['location'][0] or 'true'} AND {box}""",
                   where["location"][1] + limits)
        needs = [f"project_id IN (SELECT project_id FROM {name})" for name, needed in
                 (("in_package", self.by_package), ("in_location", where["location"][0] or self.bounds)) if needed]
        self._make("sel_project", f"SELECT * FROM in_project WHERE {' AND '.join(needs) or 'true'}")
        self._make("sel_package", "SELECT * FROM in_package SEMI JOIN sel_project USING (project_id)")

    def _related(self, by_place: bool) -> None:
        self._make("sel_link", """SELECT l.* EXCLUDE (record) FROM map_link l SEMI JOIN sel_package USING (package_id)
                                  WHERE l.location_id IN (SELECT location_id FROM in_location SEMI JOIN sel_project USING (project_id))""")
        near = "WHERE location_id IN (SELECT location_id FROM sel_link)" if by_place else ""
        dated = " AND as_of <= ?" if self.as_of else ""
        day = [self.as_of] if self.as_of else []
        self._make("sel_location", f"""SELECT x.*, f.implementation_status FROM in_location x SEMI JOIN sel_project USING (project_id)
            LEFT JOIN (SELECT location_id, CASE WHEN bool_and(status = 'completed') THEN 'some_work_completed' ELSE 'in_progress' END
                       AS implementation_status FROM site_progress WHERE location_id IS NOT NULL{dated} GROUP BY location_id) f
            USING (location_id) {near}""", day)
        self._make("sel_contract", f"""SELECT c.contract_id, c.project_id, c.package_id, c.organisation_id, c.supplier_name,
                   c.supplier_country_code, c.amount_usd, c.signed_on FROM contract_view c SEMI JOIN sel_project USING (project_id)
            WHERE {'c.package_id IN (SELECT package_id FROM sel_package)' if self.by_package else 'true'}
              AND {'c.signed_on <= ?' if self.as_of else 'true'}""", day)
        self._make("sel_supplier", """SELECT organisation_id AS supplier_id, min(supplier_name) AS name,
                   min(supplier_country_code) AS country_code, count(*) AS contracts, coalesce(sum(amount_usd), 0) AS value_usd
            FROM sel_contract WHERE organisation_id IS NOT NULL GROUP BY organisation_id""")
        self._make("sel_event", f"""SELECT project_id || ':' || change_type || ':' || strftime(changed_on, '%Y-%m-%d') AS event_id,
                   project_id, change_type, changed_on, description AS name FROM project_change SEMI JOIN sel_project USING (project_id)
            WHERE {'changed_on <= ?' if self.as_of else 'true'}""", day)
        self._make("sel_warning", f"""SELECT w.warning_id, w.project_id, w.package_id, w.severity, w.raised_on FROM map_warning w
            SEMI JOIN sel_project USING (project_id)
            WHERE {self.warned} AND (w.package_id IS NULL OR w.package_id IN (SELECT package_id FROM sel_package))""")
        self._make("sel_report", f"""SELECT project_id, r.status AS status, r.day AS reported_on FROM (
                SELECT project_id, arg_max({{'status': status, 'day': reported_on}}, report_no) AS r FROM map_report
                SEMI JOIN sel_project USING (project_id) WHERE {'reported_on <= ?' if self.as_of else 'true'} GROUP BY project_id)""", day)

    # --- one subject as (id, name, mapped)

    def subject(self, name: str) -> str:
        return {
            "projects": """SELECT project_id AS id, name, project_id IN (SELECT project_id FROM sel_location WHERE latitude IS NOT NULL)
                           AS mapped FROM sel_project""",
            "countries": """SELECT country_code AS id, min(country_name) AS name, false AS mapped FROM sel_project
                            WHERE country_code IS NOT NULL GROUP BY country_code""",
            "regions": "SELECT DISTINCT region AS id, region AS name, false AS mapped FROM sel_project WHERE region IS NOT NULL",
            "packages": """SELECT package_id AS id, name, package_id IN (SELECT package_id FROM sel_link) AS mapped FROM sel_package""",
            "suppliers": "SELECT supplier_id AS id, name, false AS mapped FROM sel_supplier",
            "locations": "SELECT location_id AS id, name, latitude IS NOT NULL AS mapped FROM sel_location",
            "events": "SELECT event_id AS id, name, false AS mapped FROM sel_event",
            "contracts": "SELECT contract_id AS id, contract_id AS name, false AS mapped FROM sel_contract",
            "warnings": """SELECT warning_id AS id, NULL AS name, false AS mapped,
                           list_position(['high', 'medium', 'low'], severity) AS first, raised_on FROM sel_warning""",
            "relationships": "SELECT package_id || '>' || location_id AS id, NULL AS name, true AS mapped, package_id, location_id FROM sel_link",
        }[name]

    def matches(self, subject: str, q: str | None = None, limit: int | None = None, offset: int = 0) -> dict:
        """How many records of a subject there are and, with a limit, which ones: [(id, name, mapped)]."""
        found = f"({self.subject(subject)})"
        params: list = []
        if q:
            found = f"(SELECT * FROM {found} WHERE contains(lower(concat_ws(' ', id, name)), ?))"
            params = [q.lower()]
        total, mapped = self.one(f"SELECT count(*), count(*) FILTER (mapped) FROM {found}", params)
        order = "first, raised_on, id" if subject == "warnings" else "coalesce(name, id), id"
        items = self.rows(f"SELECT id, name, mapped FROM {found} ORDER BY {order} LIMIT ? OFFSET ?", params + [limit, offset]) \
            if limit else []
        return {"total": total, "mapped": mapped, "items": items}


@contextmanager
def select(wanted: dict | None = None, custom: list[dict] | None = None, bounds: tuple[float, float, float, float] | None = None,
           as_of: str | None = None, preset: str | None = None, today: date | None = None):
    """`wanted` maps a field of filters.FIELDS to its values; `custom` holds named rules; bounds are west, south, east, north."""
    con = db.connect(read_only=True)
    cursor = con.cursor()       # temporary tables belong to this cursor alone
    try:
        yield Selection(cursor, wanted, custom, bounds, as_of, preset, today)
    finally:
        cursor.close()
        con.close()


def meta(name: str):
    return json.loads(records.rows("SELECT value FROM map_meta WHERE name = ?", [name])[0]["value"])


# --- totals

def overview(subject: str = "projects", wanted: dict | None = None, custom: list[dict] | None = None, q: str | None = None,
             bounds: tuple[float, float, float, float] | None = None, as_of: str | None = None, preset: str | None = None,
             colour_by: str | None = None, size_by: str | None = None, today: date | None = None) -> dict:
    with select(wanted, custom, bounds, as_of, preset, today) as s:
        chosen = s.preset or {}
        colour = colour_by or chosen.get("colourBy")
        colour = colour if colour in COLOURS[subject] else (COLOURS[subject] or [None])[0]
        size = size_by or chosen.get("sizeBy")
        found = s.matches(subject, q)
        totals = _totals(s)
        mapped = s.one("SELECT count(DISTINCT project_id) FROM sel_location WHERE latitude IS NOT NULL")[0]
        dates = [r[0] for r in s.rows(f"""SELECT DISTINCT reported_on FROM map_report SEMI JOIN sel_project USING (project_id)
                                          ORDER BY 1 DESC LIMIT {HISTORY + 1}""")]
        return {
            "context": {"subject": subject, "reportingDate": s.today.isoformat(), "asOf": as_of,
                        "historicalDates": dates[:HISTORY][::-1], "olderDatesLeftOut": len(dates) > HISTORY,
                        "bounds": list(bounds) if bounds else None, "query": q, "preset": preset,
                        "filters": {c["field"]: c["value"] for c in s.panel}, "rules": s.rules,
                        "mappedProjects": mapped, "unmappedProjects": totals["projects"] - mapped},
            "totals": totals,
            "results": {"entityType": subject, "total": found["total"], "mapped": found["mapped"],
                        "unmapped": found["total"] - found["mapped"]},
            "countries": _countries(s),
            "clusters": _clusters(s),
            "legend": _legend(s, subject, colour),
            "filterOptions": meta("options"),
            "filterFields": [{"field": f, "label": label, "appliesTo": level, "type": kind, "conditions": list(filters.OPS[kind])}
                             for f, (label, level, kind) in filters.FIELDS.items()],
            "layers": [{"layerId": "projects", "type": "country", "available": totals["countries"] > 0, "active": subject == "projects"},
                       {"layerId": "locations", "type": "point", "available": mapped > 0, "active": True},
                       {"layerId": "relationships", "type": "line", "available": totals["relationships"] > 0, "active": False},
                       {"layerId": "events", "type": "list", "available": totals["events"] > 0, "active": subject == "events"},
                       {"layerId": "boundaries", "type": "area", "available": False, "active": False}],
            "appearance": {"colourBy": colour, "sizeBy": size if size in SIZES[subject] else None, "colourOptions": COLOURS[subject],
                           "sizeOptions": SIZES[subject], "modes": ["markers", "clusters"]},
            "presets": PRESETS,
            "evidence": meta("sources"),
            "coverage": _coverage(mapped, as_of),
        }


def _totals(s: Selection) -> dict:
    projects, countries, regions, commitment = s.one("""SELECT count(*), count(DISTINCT country_code), count(DISTINCT region),
                                                        coalesce(sum(commitment_usd), 0) FROM sel_project""")
    contracts, value = s.one("SELECT count(*), coalesce(sum(amount_usd), 0) FROM sel_contract")
    severity = dict(s.rows("SELECT severity, count(*) FROM sel_warning GROUP BY 1"))
    count = {name: s.one(f"SELECT count(*) FROM sel_{table}")[0] for name, table in
             (("packages", "package"), ("suppliers", "supplier"), ("locations", "location"), ("events", "event"), ("relationships", "link"))}
    return {"projects": projects, "countries": countries, "regions": regions, "commitmentUsd": commitment, "contracts": contracts,
            "contractValueUsd": value, **count, "warnings": {k: severity.get(k, 0) for k in ("high", "medium", "low")}}


def _countries(s: Selection) -> list[dict]:
    return [{"code": code, "name": name, "region": region, "projects": projects, "commitmentUsd": usd, "packages": packages}
            for code, name, region, projects, usd, packages in s.rows("""
                SELECT p.country_code, min(p.country_name), min(p.region), count(*), coalesce(sum(p.commitment_usd), 0),
                       coalesce(sum(k.n), 0)::BIGINT
                FROM sel_project p LEFT JOIN (SELECT project_id, count(*) AS n FROM sel_package GROUP BY project_id) k USING (project_id)
                WHERE p.country_code IS NOT NULL GROUP BY p.country_code ORDER BY p.country_code""")]


def _clusters(s: Selection) -> list[dict]:
    """The located points on a grid over the shown area, at most GRID x GRID of them. A smaller `bounds` splits them."""
    west, south, east, north = s.bounds or s.one("""SELECT min(longitude), min(latitude), max(longitude), max(latitude)
                                                    FROM sel_location WHERE latitude IS NOT NULL""")
    if west is None:
        return []
    across, up = max(east - west, 0.001), max(north - south, 0.001)
    return [{"latitude": lat, "longitude": lon, "locations": n, "projects": projects, "bounds": [w, so, e, no],
             "locationId": one if n == 1 else None, "name": name if n == 1 else None}
            for lat, lon, n, projects, w, so, e, no, one, name in s.rows(f"""
                SELECT avg(latitude), avg(longitude), count(*), count(DISTINCT project_id), min(longitude), min(latitude),
                       max(longitude), max(latitude), min(location_id), min(name)
                FROM (SELECT *, least(floor((longitude - ?) / ? * {GRID}), {GRID - 1}) AS cx,
                             least(floor((latitude - ?) / ? * {GRID}), {GRID - 1}) AS cy FROM sel_location WHERE latitude IS NOT NULL)
                GROUP BY cx, cy ORDER BY cy, cx""", [west, across, south, up])]


def _legend(s: Selection, subject: str, colour: str | None) -> dict | None:
    """How many records have each value of the colour attribute. `null` counts the records without a value."""
    if not colour or colour == "projects":
        return None
    source = {"sector": "SELECT sector FROM sel_project", "projectStatus": "SELECT status FROM sel_project",
              "implementationStatus": "SELECT implementation_status FROM sel_location" if subject == "locations" else
              "SELECT r.status FROM sel_project LEFT JOIN sel_report r USING (project_id)",
              "stage": "SELECT stage FROM sel_package", "category": "SELECT category FROM sel_package",
              "method": "SELECT method FROM sel_package", "agency": "SELECT agency FROM sel_package",
              "severity": """SELECT ['high', 'medium', 'low'][w.first] FROM sel_package LEFT JOIN (SELECT package_id,
                             min(list_position(['high', 'medium', 'low'], severity)) AS first FROM sel_warning GROUP BY 1) w USING (package_id)""",
              "country": "SELECT country_code FROM sel_supplier", "precision": "SELECT precision FROM sel_location",
              "type": "SELECT change_type FROM sel_event"}[colour]
    found = s.rows(f"SELECT v, count(*) FROM ({source}) t(v) GROUP BY v ORDER BY 2 DESC, 1 LIMIT {LEGEND + 1}")
    return {"attribute": colour, "values": [{"value": v, "count": n} for v, n in found[:LEGEND]], "truncated": len(found) > LEGEND}


def _coverage(mapped: int, as_of: str | None) -> list[dict]:
    return [
        {"item": "locations", "status": "missing" if not mapped else "partial",
         "reason": "No location points for this selection." if not mapped else
                   "Points from the project record are approximate, not verified sites. Some projects may have none."},
        {"item": "packageLocations", "status": "partial",
         "reason": "A package is related to an area by its description or by its agency, never to a work site."},
        {"item": "events", "status": "partial", "reason": "Restructurings and closing date changes of the project. No external "
                                                           "event or policy source is loaded."},
        {"item": "supplierLocations", "status": "missing", "reason": "Only the supplier's country is published."},
        {"item": "boundaries", "status": "missing", "reason": "No boundary dataset is loaded."}] \
        + ([{"item": "history", "status": "partial", "reason": "A past date shows notices, contracts, ratings and statements "
             "published by then. Warnings and plan statuses are not available for the past."}] if as_of else [])


# --- records

def page(entity: str = "projects", wanted: dict | None = None, custom: list[dict] | None = None, q: str | None = None,
         bounds: tuple[float, float, float, float] | None = None, as_of: str | None = None, preset: str | None = None,
         limit: int = 50, offset: int = 0, today: date | None = None) -> dict:
    """Full records of one kind, a page at a time, in a fixed order. `total` equals the total of the overview."""
    with select(wanted, custom, bounds, as_of, preset, today) as s:
        found = s.matches(entity, q, limit, offset)
        ids = [r[0] for r in found["items"]]
        items = _READ[entity](s, ids) if ids else []
        used = {i.get("evidence_id") or i.get("evidenceId") for i in items}
        if entity == "locations":
            used |= {f for i in items for f in i["evidenceIds"]}
        return {"entityType": entity, "total": found["total"], "mapped": found["mapped"], "limit": limit, "offset": offset,
                "nextOffset": offset + limit if offset + limit < found["total"] else None,
                "items": [{**i, "mapped": r[2]} for i, r in zip(items, found["items"])], "documents": records.documents(used)}


def _in(ids: list) -> str:
    return f"({', '.join('?' for _ in ids)})"


def _grouped(s: Selection, sql: str, ids: list) -> dict[str, list]:
    """{owner: [references]} for one page, at most REFERENCES each."""
    return {owner: found[:REFERENCES] for owner, found in s.rows(sql.format(ids=_in(ids)), ids)}


def _projects(s: Selection, ids: list[str]) -> list[dict]:
    where = _grouped(s, "SELECT project_id, list(location_id ORDER BY location_id) FROM sel_location WHERE project_id IN {ids} GROUP BY 1", ids)
    report = {r[0]: r[1:] for r in s.rows(f"SELECT project_id, status, reported_on FROM sel_report WHERE project_id IN {_in(ids)}", ids)}
    # An awarded package is finished; a cancelled or only planned one is neither; the rest are active. The data says
    # nothing about stale or replaced packages.
    counts = {r[0]: {"active": r[1], "finished": r[2], "replaced": 0, "stale": 0} for r in s.rows(f"""
        SELECT project_id, count(*) FILTER (WHERE coalesce(stage, '') NOT IN ('awarded', 'cancelled', 'planned')),
               count(*) FILTER (WHERE stage = 'awarded')
        FROM sel_package WHERE project_id IN {_in(ids)} GROUP BY 1""", ids)}
    none = {"active": 0, "finished": 0, "replaced": 0, "stale": 0}
    return [{**p, "implementationStatus": report.get(p["projectId"], (None, None))[0],
             "latestProgressOn": report.get(p["projectId"], (None, None))[1], "locationIds": where.get(p["projectId"], []),
             "packages": counts.get(p["projectId"], none), "tracked": True} for p in catalog.projects(ids, s.today)]


def _packages(s: Selection, ids: list[str]) -> list[dict]:
    where = _grouped(s, "SELECT package_id, list(location_id ORDER BY location_id) FROM sel_link WHERE package_id IN {ids} GROUP BY 1", ids)
    signed = _grouped(s, "SELECT package_id, list(contract_id ORDER BY contract_id) FROM sel_contract WHERE package_id IN {ids} GROUP BY 1", ids)
    raised = _grouped(s, "SELECT package_id, list(warning_id ORDER BY warning_id) FROM sel_warning WHERE package_id IN {ids} GROUP BY 1", ids)
    found = {i: json.loads(r) for i, r in s.rows(f"SELECT package_id, record FROM map_package WHERE package_id IN {_in(ids)}", ids)}
    out = []
    for i in ids:
        k = found[i]
        if s.as_of and not (k["signed_on"] and k["signed_on"] <= s.as_of):
            k = {**k, "status": "unknown", "plan_status": None, "signed_on": None, "contract_count": 0, "contract_value_usd": None}
        out.append({**k, "locationIds": where.get(i, []), "contractIds": signed.get(i, []), "warningIds": raised.get(i, [])})
    return out


def _table(name: str, key: str, ids: list[str]) -> list[dict]:
    found = {r[key]: r for r in records.rows(f"SELECT COLUMNS(lambda c: NOT starts_with(c, '_')) FROM {name} WHERE {key} IN {_in(ids)}", ids)}
    return [found[i] for i in ids]


def _locations(s: Selection, ids: list[str]) -> list[dict]:
    status = dict(s.rows(f"SELECT location_id, implementation_status FROM sel_location WHERE location_id IN {_in(ids)}", ids))
    packages = _grouped(s, "SELECT location_id, list(package_id ORDER BY package_id) FROM sel_link WHERE location_id IN {ids} GROUP BY 1", ids)
    until = " AND as_of <= ?" if s.as_of else ""
    said = {i: docs for i, docs in s.rows(f"""SELECT location_id, list(DISTINCT doc_id) FROM site_progress WHERE location_id IN {_in(ids)}{until}
                                              GROUP BY 1""", ids + ([s.as_of] if s.as_of else []))}
    return [{**x, "type": "area", "implementation_status": status[x["location_id"]], "packageIds": packages.get(x["location_id"], []),
             "evidenceIds": sorted(d for d in said.get(x["location_id"], []) if d)} for x in _table("location_view", "location_id", ids)]


def _suppliers(s: Selection, ids: list[str]) -> list[dict]:
    contracts = _grouped(s, "SELECT organisation_id, list(contract_id ORDER BY contract_id) FROM sel_contract WHERE organisation_id IN {ids} GROUP BY 1", ids)
    found = {r[0]: r for r in s.rows(f"SELECT supplier_id, name, country_code, contracts, value_usd FROM sel_supplier WHERE supplier_id IN {_in(ids)}", ids)}
    return [{"supplierId": i, "name": found[i][1], "countryCode": found[i][2], "locationVerified": False, "contracts": found[i][3],
             "contractIds": contracts[i], "contractValueUsd": found[i][4]} for i in ids]


def _countries_page(s: Selection, ids: list[str]) -> list[dict]:
    found = {c["code"]: c for c in _countries(s)}
    return [found[i] for i in ids]


def _regions(s: Selection, ids: list[str]) -> list[dict]:
    found = {r[0]: r for r in s.rows("""SELECT region, count(*), count(DISTINCT country_code), coalesce(sum(commitment_usd), 0)
                                        FROM sel_project GROUP BY region""")}
    return [{"region": i, "projects": found[i][1], "countries": found[i][2], "commitmentUsd": found[i][3]} for i in ids]


def _events(s: Selection, ids: list[str]) -> list[dict]:
    projects = sorted({r[0] for r in s.rows(f"SELECT project_id FROM sel_event WHERE event_id IN {_in(ids)}", ids)})
    found = {c["changeId"]: c for c in progress.changes(projects)}
    return [{"eventId": i, "type": found[i]["type"], "name": found[i]["description"], "description": None, "status": "documented",
             "effectiveOn": found[i]["changedOn"], "projectId": found[i]["projectId"], "relationship": "documented", "locationId": None,
             "evidenceId": found[i]["evidenceId"]} for i in ids]


def _warnings(s: Selection, ids: list[str]) -> list[dict]:
    found = dict(s.rows(f"SELECT warning_id, record FROM map_warning w WHERE {s.warned} AND warning_id IN {_in(ids)}", ids))
    return [json.loads(found[i]) for i in ids]


def _relationships(s: Selection, ids: list[str]) -> list[dict]:
    found = dict(s.rows(f"SELECT package_id || '>' || location_id AS id, record FROM map_link WHERE id IN {_in(ids)}", ids))
    return [json.loads(found[i]) for i in ids]


_READ = {"projects": _projects, "countries": _countries_page, "regions": _regions, "packages": _packages, "suppliers": _suppliers,
         "locations": _locations, "events": _events, "contracts": lambda s, ids: _table("contract_view", "contract_id", ids),
         "warnings": _warnings, "relationships": _relationships}


def _range(c: dict) -> dict:
    """The panel sends numbers and dates as (from, to), where either side may be missing."""
    if filters.FIELDS[c["field"]][2] == "text":
        return c
    low, high = c["value"]
    ops = ("at_least", "at_most") if filters.FIELDS[c["field"]][2] == "number" else ("on_or_after", "on_or_before")
    if low is not None and high is not None:
        return {**c, "op": "between", "value": [low, high]}
    return {**c, "op": ops[0] if low is not None else ops[1], "value": low if low is not None else high}
