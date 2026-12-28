"""The map, one project's implementation view and the data catalog. Each record once, related by id."""
from __future__ import annotations

from datetime import date

from procintel.core import db
from procintel.portfolio import records, rules
from procintel.projects import catalog

SUBJECTS = ("projects", "countries", "regions", "packages", "suppliers", "locations")


def overview(subject: str = "projects", country: str | None = None, sector: str | None = None,
             project_id: str | None = None, today: date | None = None) -> dict:
    today = today or date.today()
    projects = catalog.list_projects(country=country, limit=100000, today=today)["projects"]
    projects = [p for p in projects if (not sector or p["sector"] == sector) and (not project_id or p["projectId"] == project_id)]
    ids = [p["projectId"] for p in projects]
    packages = records.table("package_view", ids)
    contracts = records.table("contract_view", ids)
    locations = records.table("location_view", ids)
    mapped = {x["project_id"] for x in locations if x["latitude"] is not None}
    countries = {p["country"]["code"]: p["country"] for p in projects if p["country"]}
    suppliers = {}
    for c in contracts:
        if c["organisation_id"]:
            s = suppliers.setdefault(c["organisation_id"], {
                "supplierId": c["organisation_id"], "name": c["supplier_name"], "countryCode": c["supplier_country_code"],
                "locationVerified": False, "contractIds": []})
            s["contractIds"].append(c["contract_id"])
    return {
        "context": {"subject": subject, "reportingDate": today.isoformat(), "historicalDates": [],
                    "filters": {"country": country, "sector": sector, "projectId": project_id},
                    "mappedProjectIds": sorted(mapped), "unmappedProjectIds": sorted(set(ids) - mapped)},
        "projects": [{**p, "implementationStatus": None, "latestProgressOn": None} for p in projects],
        "countries": sorted(countries.values(), key=lambda c: c["code"]),
        "packages": packages,
        "contracts": contracts,
        "suppliers": sorted(suppliers.values(), key=lambda s: s["supplierId"]),
        "locations": locations,
        "events": None,
        "warnings": rules.warnings(projects, packages, today),
        "filterOptions": {
            "country": sorted(countries), "sector": sorted({p["sector"] for p in projects if p["sector"]}),
            "status": sorted({p["status"] for p in projects if p["status"]}),
            "packageStatus": sorted({k["status"] for k in packages}),
            "procurementMethod": sorted({k["method_code"] for k in packages if k["method_code"]})},
        "layers": [{"layerId": "projects", "type": "country", "available": bool(countries)},
                   {"layerId": "locations", "type": "point", "available": bool(mapped)},
                   {"layerId": "events", "type": "point", "available": False},
                   {"layerId": "boundaries", "type": "area", "available": False}],
        "presets": [{"presetId": "portfolio", "subject": "projects", "colourBy": "sector"}],
        "evidence": records.sources(),
        "coverage": [
            {"item": "locations", "status": "missing" if not mapped else "partial",
             "reason": "No location points for this selection." if not mapped else
                       "Points from the project record are approximate, not verified sites. Some projects may have none."},
            {"item": "boundaries", "status": "missing", "reason": "No boundary dataset is loaded."},
            {"item": "events", "status": "missing", "reason": "No event or policy source is loaded."}],
    }


def implementation(project_id: str, today: date | None = None) -> dict | None:
    today = today or date.today()
    project = catalog.get_project(project_id, today)
    if not project:
        return None
    packages = records.table("package_view", [project_id])
    works = [c for c in records.table("contract_view", [project_id]) if c["category"] == "Works"]
    return {
        "project": project,
        "overview": {"status": None, "plannedProgressPercent": None, "actualProgressPercent": None, "latestProgressOn": None,
                     "plannedCompletionOn": project["closingDate"], "expectedCompletionOn": None},
        "locations": records.table("location_view", [project_id]),
        "relatedWorksContracts": works,
        "sites": None, "activities": None, "plannedAndActualWork": None, "latestDevelopment": None, "history": None,
        "futurePlan": None, "imagery": None,
        "warnings": rules.warnings([project], packages, today),
        "evidence": records.sources(),
        "coverage": [{"item": item, "status": "missing", "reason": reason} for item, reason in (
            ("sites", "No public source gives this project's sites, boundaries or routes."),
            ("activities", "Implementation activities and quantities are not published as data."),
            ("physicalProgress", "Physical progress is not published as data."),
            ("imagery", "No imagery or inspection source is connected."))],
    }


CATALOG = {
    "project_profile": ("World Bank projects", "record"), "project_team": ("Project team leads", "record"),
    "project_theme": ("Project themes", "record"), "financing_view": ("Loans and credits", "record"),
    "package_view": ("Procurement packages", "record"), "contract_view": ("Contract awards", "record"),
    "location_view": ("Project locations", "geographic layer"),
}


def data_catalog(source_id: str | None = None) -> dict | None:
    wanted = [source_id] if source_id else list(CATALOG)
    if any(name not in CATALOG for name in wanted):
        return None
    out = []
    for name in wanted:
        title, kind = CATALOG[name]
        total = records.rows(f"SELECT count(*) AS n, strftime(max(_ingested_at), '%Y-%m-%d') AS d FROM {name}")[0]
        entry = {"sourceId": name, "title": title, "category": "project", "type": kind, "provider": "World Bank",
                 "dataDate": total["d"], "records": total["n"], "available": total["n"] > 0,
                 "hasLocation": name == "location_view"}
        if source_id:
            con = db.connect(read_only=True)
            try:
                entry["fields"] = [r[0] for r in con.execute(f"DESCRIBE {name}").fetchall() if not r[0].startswith("_")]
            finally:
                con.close()
            entry["sample"] = records.table(name)[:5]
        out.append(entry)
    return {"sources": out}
