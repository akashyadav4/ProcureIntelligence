"""The map: every record once, related by id. Projects, packages, locations and the rest pass one set of filters."""
from __future__ import annotations

from datetime import date

from procintel.geospatial import filters, places
from procintel.portfolio import plans, progress, records, rules
from procintel.projects import catalog

SUBJECTS = ("projects", "countries", "regions", "packages", "suppliers", "locations", "events")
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


def _at(day: str, packages: list[dict], contracts: list[dict]) -> tuple[list[dict], list[dict]]:
    """What was on record at a past date: notices published and contracts signed by then."""
    contracts = [c for c in contracts if c["signed_on"] and c["signed_on"] <= day]
    kept = []
    for k in packages:
        signed = k["signed_on"] and k["signed_on"] <= day
        if signed or (k["first_notice_on"] and k["first_notice_on"] <= day):
            kept.append(k if signed else {**k, "status": "unknown", "plan_status": None, "signed_on": None,
                                          "contract_count": 0, "contract_value_usd": None})
    return kept, contracts


def overview(subject: str = "projects", wanted: dict | None = None, custom: list[dict] | None = None, q: str | None = None,
             bounds: tuple[float, float, float, float] | None = None, as_of: str | None = None, preset: str | None = None,
             colour_by: str | None = None, size_by: str | None = None, today: date | None = None) -> dict:
    """`wanted` maps a field of filters.FIELDS to its values; `custom` holds named rules; bounds are west, south, east, north."""
    today = today or date.today()
    chosen = next((p for p in PRESETS if p["presetId"] == preset), None)
    panel = [{"field": f, "op": "is", "value": v} for f, v in (wanted or {}).items() if v not in (None, [], "")]
    named = filters.check(chosen["rules"] if chosen else []) + filters.check(custom or [])
    active = filters.check([{"name": "Filters", "conditions": [_range(c) for c in panel]}] if panel else []) + named

    projects = catalog.list_projects(limit=100000, today=today)["projects"]
    ids = [p["projectId"] for p in projects]
    packages = plans.activities(ids)
    contracts = records.table("contract_view", ids)
    every_location = records.table("location_view", ids)
    options = _options(projects, packages, every_location)
    milestones = plans.milestones(packages, contracts, today)
    indicators = [{**i, "projectId": p} for p in ids for i in progress.indicators(p)]
    warnings = rules.warnings(projects, packages, today, milestones, indicators)
    links = places.relationships(packages, every_location)
    if as_of:
        packages, contracts = _at(as_of, packages, contracts)
        warnings = []      # they describe today's records
    severities: dict[str, set] = {}
    for w in warnings:
        if w["packageId"]:
            severities.setdefault(w["packageId"], set()).add(w["severity"])
    name_of = {x["location_id"]: x["name"] for x in every_location}
    where: dict[str, set] = {}
    for link in links:
        where.setdefault(link["fromId"], set()).update((name_of[link["toId"]], places.short(name_of[link["toId"]])))
    projects, packages, locations = filters.apply(active, projects, packages, every_location, severities, where)
    if bounds:
        west, south, east, north = bounds
        locations = [x for x in locations if x["latitude"] is not None and south <= x["latitude"] <= north
                     and west <= x["longitude"] <= east]
        inside = {x["project_id"] for x in locations}
        projects = [p for p in projects if p["projectId"] in inside]
        packages = [k for k in packages if k["project_id"] in inside]
    ids = [p["projectId"] for p in projects]
    kept = {k["package_id"] for k in packages}
    narrowed = any(filters.FIELDS[c["field"]][1] == "package" for r in active if r["enabled"] for c in r["conditions"])
    contracts = [c for c in contracts if c["project_id"] in ids and (c["package_id"] in kept or not narrowed)]
    warnings = [w for w in warnings if w["projectId"] in ids and (not w["packageId"] or w["packageId"] in kept)]
    here = {x["location_id"] for x in locations}
    links = [x for x in links if x["fromId"] in kept and x["toId"] in here]
    if narrowed and {k for k in ("place",)} & {c["field"] for r in active if r["enabled"] for c in r["conditions"]}:
        locations = [x for x in locations if x["location_id"] in {link["toId"] for link in links}]

    ratings = {}
    for pid in ids:
        seen = [r for r in progress.reports(pid) if not as_of or r["reportedOn"] <= as_of]
        ratings[pid] = seen[-1] if seen else None
    facts = [f for f in records.table("site_progress", ids) if not as_of or f["as_of"] <= as_of]
    areas = {}
    for f in facts:
        if f["location_id"]:
            areas.setdefault(f["location_id"], set()).add(f["status"])
    locations = [{**x, "type": "area", "implementation_status": None if x["location_id"] not in areas else
                  places.area_status(areas[x["location_id"]])} for x in locations]
    mapped = {x["project_id"] for x in locations if x["latitude"] is not None}
    suppliers: dict[str, dict] = {}
    for c in contracts:
        if c["organisation_id"]:
            s = suppliers.setdefault(c["organisation_id"], {
                "supplierId": c["organisation_id"], "name": c["supplier_name"], "countryCode": c["supplier_country_code"],
                "locationVerified": False, "contractIds": [], "contractValueUsd": 0.0})
            s["contractIds"].append(c["contract_id"])
            s["contractValueUsd"] += c["amount_usd"] or 0
    events = [{"eventId": c["changeId"], "type": c["type"], "name": c["description"], "description": None, "status": "documented",
               "effectiveOn": c["changedOn"], "projectId": c["projectId"], "relationship": "documented", "locationId": None,
               "evidenceId": c["evidenceId"]} for c in progress.changes(ids) if not as_of or c["changedOn"] <= as_of]
    countries = {p["country"]["code"]: p["country"] for p in projects if p["country"]}
    records_of = {
        "projects": [(p["projectId"], p["name"], p["projectId"] in mapped) for p in projects],
        "countries": [(c["code"], c["name"], False) for c in countries.values()],
        "regions": [(r, r, False) for r in {c["region"] for c in countries.values() if c["region"]}],
        "packages": [(k["package_id"], k["description"] or k["reference"], k["package_id"] in {x["fromId"] for x in links})
                     for k in packages],
        "suppliers": [(s["supplierId"], s["name"], False) for s in suppliers.values()],
        "locations": [(x["location_id"], x["name"], x["latitude"] is not None) for x in locations],
        "events": [(e["eventId"], e["name"], False) for e in events]}
    found = [r for r in records_of[subject] if not q or q.lower() in f"{r[0]} {r[1]}".lower()]
    used = {e["evidenceId"] for e in events} | {k["evidence_id"] for k in packages} | {f["doc_id"] for f in facts}
    colour = colour_by if colour_by in COLOURS[subject] else (chosen or {}).get("colourBy") if not colour_by else None
    size = size_by if size_by in SIZES[subject] else (chosen or {}).get("sizeBy") if not size_by else None
    return {
        "context": {"subject": subject, "reportingDate": today.isoformat(), "asOf": as_of,
                    "historicalDates": sorted({r["reportedOn"] for p in ids for r in progress.reports(p)}),
                    "bounds": list(bounds) if bounds else None, "query": q, "preset": preset,
                    "filters": {c["field"]: c["value"] for c in panel}, "rules": named,
                    "mappedProjectIds": sorted(mapped), "unmappedProjectIds": sorted(set(ids) - mapped)},
        "results": {"entityType": subject, "total": len(found), "mapped": sum(1 for r in found if r[2]),
                    "items": [{"id": r[0], "name": r[1], "mapped": r[2]} for r in sorted(found, key=lambda r: str(r[1] or r[0]))]},
        "projects": [{**p, "implementationStatus": ratings[p["projectId"]]["ratings"].get("implementation_progress")
                      if ratings[p["projectId"]] else None,
                      "latestProgressOn": ratings[p["projectId"]]["reportedOn"] if ratings[p["projectId"]] else None,
                      "locationIds": [x["location_id"] for x in locations if x["project_id"] == p["projectId"]]} for p in projects],
        "countries": sorted(countries.values(), key=lambda c: c["code"]),
        "packages": packages,
        "contracts": contracts,
        "suppliers": sorted(suppliers.values(), key=lambda s: s["supplierId"]),
        "locations": locations,
        "events": events,
        "warnings": warnings,
        "relationships": links,
        "filterOptions": options,
        "filterFields": [{"field": f, "label": label, "appliesTo": level, "type": kind, "conditions": list(filters.OPS[kind])}
                         for f, (label, level, kind) in filters.FIELDS.items()],
        "layers": [{"layerId": "projects", "type": "country", "available": bool(countries), "active": subject == "projects"},
                   {"layerId": "locations", "type": "point", "available": bool(mapped), "active": True},
                   {"layerId": "relationships", "type": "line", "available": bool(links), "active": False},
                   {"layerId": "events", "type": "list", "available": bool(events), "active": subject == "events"},
                   {"layerId": "boundaries", "type": "area", "available": False, "active": False}],
        "appearance": {"colourBy": colour or (COLOURS[subject] or [None])[0], "sizeBy": size or None,
                       "colourOptions": COLOURS[subject], "sizeOptions": SIZES[subject], "modes": ["markers", "clusters"]},
        "presets": PRESETS,
        "evidence": records.sources(),
        "documents": records.documents(used),
        "coverage": [
            {"item": "locations", "status": "missing" if not mapped else "partial",
             "reason": "No location points for this selection." if not mapped else
                       "Points from the project record are approximate, not verified sites. Some projects may have none."},
            {"item": "packageLocations", "status": "partial",
             "reason": "A package is related to an area by its description or by its agency, never to a work site."},
            {"item": "events", "status": "partial", "reason": "Restructurings and closing date changes of the project. No external "
                                                               "event or policy source is loaded."},
            {"item": "supplierLocations", "status": "missing", "reason": "Only the supplier's country is published."},
            {"item": "boundaries", "status": "missing", "reason": "No boundary dataset is loaded."}]
        + ([{"item": "history", "status": "partial", "reason": "A past date shows notices, contracts, ratings and statements "
             "published by then. Warnings and plan statuses are not available for the past."}] if as_of else []),
    }


def _range(c: dict) -> dict:
    """The panel sends numbers and dates as (from, to), where either side may be missing."""
    if filters.FIELDS[c["field"]][2] == "text":
        return c
    low, high = c["value"]
    ops = ("at_least", "at_most") if filters.FIELDS[c["field"]][2] == "number" else ("on_or_after", "on_or_before")
    if low is not None and high is not None:
        return {**c, "op": "between", "value": [low, high]}
    return {**c, "op": ops[0] if low is not None else ops[1], "value": low if low is not None else high}


def _options(projects: list[dict], packages: list[dict], locations: list[dict]) -> dict:
    def values(found) -> list:
        return sorted({v for v in found if v})
    amounts = [v for v in map(filters.package_value, packages) if v is not None]
    return {"region": values(p["country"]["region"] for p in projects if p["country"]),
            "country": values(p["country"]["code"] for p in projects if p["country"]),
            "project": values(p["projectId"] for p in projects), "sector": values(p["sector"] for p in projects),
            "theme": values(t["name"] for p in projects for t in p["themes"]),
            "projectStatus": values(p["status"] for p in projects), "stage": values(k["status"] for k in packages),
            "category": values(k["category"] for k in packages), "method": values(k["method_code"] for k in packages),
            "agency": values(k["agency"] for k in packages), "severity": list(rules.ORDER),
            "valueUsd": {"min": min(amounts), "max": max(amounts)} if amounts else None,
            "place": values(x["name"] for x in locations), "precision": values(x["precision"] for x in locations)}
