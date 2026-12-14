"""The map snapshot of one package: where it is, what is planned and done there, and the layers to draw (GET /packages/{id}/map).

What is real and what is sample:
  stage and timeline   real: derived from the package's own dates (tender start, award, contract end) as of the chosen day.
  sites, activities    the project data holds no site coordinates. A package listed in sample_sites.json (SAMPLE data) gets its sample
                       sites and activities. Any other package gets ONE point, the most precise place of its PROJECT (table project_place,
                       procintel.monitoring.places.best): from the World Bank's IATI files, an approximate point of a populated place
                       or a region (procintel.monitoring.iati_places; precision "place" or "region"; several places of the same level
                       give their centre, properties.basis says so), else the country's capital (precision "country"). The feature has
                       properties.scope "project": it is where the project works, not where the package is. No activities. Replace load_sample() with a real source later.
  satellite scenes     sample only (sample_sites.json). No imagery provider is built in.
  tiles                the browser fetches map tiles from a public tile service (only tile numbers go out, none of our data). Defaults:
                       OpenStreetMap streets and Esri World Imagery satellite. Change them in .env: PROCINTEL_MAP_STREET_URL / _ATTRIBUTION /
                       _MAXZOOM and PROCINTEL_MAP_SATELLITE_URL (may contain {captured}) / _ATTRIBUTION / _MAXZOOM. The Esri tiles are one
                       current mosaic, not a dated scene: the scene's capturedOn comes from the sample data, not from the imagery.

A past snapshot uses what was recorded on or before the chosen day (sources and activities carry their recorded date); progress shows only
when reported on or before it; an activity's status is worked out from its dates as of that day.
"""
from __future__ import annotations

import json
import os
from datetime import date, datetime, timezone
from pathlib import Path

SAMPLE = Path(__file__).with_name("sample_sites.json")
RECORD = "package-record"


class BadDate(ValueError):
    pass


def parse_as_of(value: str | None, today: date | None = None) -> date | None:
    if value is None:
        return None
    try:
        d = date.fromisoformat(value)
    except ValueError as e:
        raise BadDate("asOf must be a date as YYYY-MM-DD") from e
    if d > (today or datetime.now(timezone.utc).date()):
        raise BadDate("asOf cannot be in the future")
    return d


def load_sample() -> dict:
    return json.loads(SAMPLE.read_text())


def _d(v) -> date | None:
    try:
        return date.fromisoformat(str(v)[:10]) if v else None
    except ValueError:
        return None


def _stage(base: dict, day: date) -> dict:
    tender, award, end = _d(base.get("tenderStart")), _d(base.get("awardDate")), _d(base.get("contractEnd"))
    if end and end <= day:
        code, on = "completed", end
    elif award and award <= day:
        code, on = ("contract" if end else "awarded"), award
    elif tender and tender <= day:
        code, on = "bidding", tender
    elif tender or award or end:
        code, on = "planning", None
    else:
        return {"code": "unknown", "effectiveOn": None, "sourceIds": []}
    return {"code": code, "effectiveOn": on.isoformat() if on else None, "sourceIds": [RECORD]}


DEFAULTS = {"PROCINTEL_MAP_STREET": ("https://tile.openstreetmap.org/{z}/{x}/{y}.png", "© OpenStreetMap contributors", "19"),
            "PROCINTEL_MAP_SATELLITE": ("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                                        "Imagery © Esri, Maxar, Earthstar Geographics", "19")}


def _env(name: str, default: str = "") -> str:
    v = os.environ.get(name)          # set but empty switches the layer off; unset uses the default
    return (default if v is None else v).strip()


def _tile(prefix: str, extra: dict) -> dict:
    url, attribution, zoom = DEFAULTS[prefix]
    return {"tileUrlTemplate": _env(prefix + "_URL", url) or None, "attribution": _env(prefix + "_ATTRIBUTION", attribution) or None,
            "maxZoom": int(_env(prefix + "_MAXZOOM", zoom) or zoom), **extra}


def _boxes(geoms: list[dict]) -> list[tuple[float, float, float, float]]:
    def pts(c):
        return [c] if c and isinstance(c[0], (int, float)) else [p for s in c for p in pts(s)]
    out = []
    for g in geoms:
        p = pts(g.get("coordinates") or [])
        if p:
            out.append((min(x for x, _ in p), min(y for _, y in p), max(x for x, _ in p), max(y for _, y in p)))
    return out


def _overlap(a, b) -> bool:
    return a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]


def _status(a: dict, day: date) -> str:
    s, e = _d(a.get("actualStartOn")), _d(a.get("actualEndOn"))
    if e and e <= day:
        return "completed"
    if s and s <= day:
        return "in_progress"
    return "planned" if a.get("plannedStartOn") or a.get("plannedEndOn") else "unknown"


def _status_on(a: dict, day: date) -> str | None:
    marks = [m for m in (a.get("plannedStartOn"), a.get("actualStartOn"), a.get("actualEndOn")) if m and _d(m) <= day]
    return max(marks) if marks else a.get("recordedAt")


def snapshot(package_id: str, base: dict, as_of: date | None, include_satellite: bool, *, places: list[dict] | None = None,
             sample: dict | None = None, today: date | None = None) -> dict:
    """`base` is the package record (monitoring views); `places` its project_place rows (country fallback)."""
    today = today or datetime.now(timezone.utc).date()
    day = as_of or today
    data = (sample if sample is not None else load_sample()).get(package_id)
    sources = [{"id": RECORD, "label": "World Bank procurement record of the package", "url": None, "recordedAt": None}]
    features, activities, note = [], [], None
    if data:
        sources += [s for s in data["sources"] if _d(s["recordedAt"]) and _d(s["recordedAt"]) <= day]
        known = {s["id"] for s in sources}
        features = [f for f in data["sites"] if set(f["properties"]["sourceIds"]) <= known]
        for a in data["activities"]:
            if not (set(a["sourceIds"]) <= known):
                continue
            prog = a.get("progress")
            prog = prog if prog and _d(prog.get("reportedOn")) and _d(prog["reportedOn"]) <= day and set(prog["sourceIds"]) <= known else None
            started = {k: (a[k] if _d(a.get(k)) and _d(a[k]) <= day else None) for k in ("actualStartOn", "actualEndOn")}
            a2 = {**a, **started}
            activities.append({"id": a["id"], "name": a["name"], "siteIds": a["siteIds"], "geometry": a.get("geometry"),
                               "status": _status(a2, day), "statusOn": _status_on(a2, day), "plannedStartOn": a.get("plannedStartOn"),
                               "plannedEndOn": a.get("plannedEndOn"), "actualStartOn": started["actualStartOn"],
                               "actualEndOn": started["actualEndOn"], "progress": prog, "sourceIds": a["sourceIds"]})
    elif places:
        # ONE point, the most precise the project has (procintel.monitoring.places.best): where the project works, not the package
        from procintel.monitoring import places as _places
        p = _places.best(places)
        props = {"name": p["place"], "kind": "site", "precision": p["level"], "scope": "project", "sourceIds": ["place-1"]}
        if p["count"] > 1:
            props["basis"] = f"centre of {p['count']} {p['level']}s"
        features = [{"type": "Feature", "id": "point-1", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]}, "properties": props}]
        sources.append({"id": "place-1", "label": p["source"], "url": None, "recordedAt": None})
    if not features:
        note = "no mapped location"
    street = {"id": "street", **_tile("PROCINTEL_MAP_STREET", {})}
    sat: dict = {"status": "not_requested", "layer": None, "reason": None}
    if include_satellite:
        geoms = [f["geometry"] for f in features] + [a["geometry"] for a in activities if a["geometry"]]
        boxes = _boxes(geoms)
        scenes = [s for s in (data or {}).get("satellite", []) if _d(s["capturedOn"]) and _d(s["capturedOn"]) <= day
                  and any(_overlap(b, c) for b in boxes for c in _boxes([s["coverage"]]))]
        template = _env("PROCINTEL_MAP_SATELLITE_URL", DEFAULTS["PROCINTEL_MAP_SATELLITE"][0])
        if not boxes:
            sat = {"status": "unavailable", "layer": None, "reason": "no_mapped_locations"}
        elif not scenes:
            sat = {"status": "unavailable", "layer": None, "reason": "no_usable_scene"}
        elif not template:
            sat = {"status": "unavailable", "layer": None, "reason": "provider_unavailable"}
        else:
            s = max(scenes, key=lambda s: s["capturedOn"])
            sat = {"status": "available", "reason": None, "layer": {
                "id": s["id"], **_tile("PROCINTEL_MAP_SATELLITE", {}), "tileUrlTemplate": template.replace("{captured}", s["capturedOn"]),
                "capturedOn": s["capturedOn"], "coverage": s["coverage"]}}
    dates = [d for d in [_d(base.get("tenderStart")), _d(base.get("awardDate")), _d(base.get("contractEnd"))]
             + [_d(s["recordedAt"]) for s in (data or {}).get("sources", [])] if d and d <= today]
    status = "available" if (features and (data or places)) else "partial"
    start = min(dates) if dates else None
    if start and day < start:       # before anything is known about the package: no history to show
        status, features, activities = "unavailable", [], []
        sources = [s for s in sources if s["id"] == RECORD]
        sat = {"status": "unavailable" if include_satellite else "not_requested", "layer": None,
               "reason": "no_mapped_locations" if include_satellite else None}
    stage = _stage(base, day) if status != "unavailable" else {"code": "unknown", "effectiveOn": None, "sourceIds": []}
    return {"packageId": package_id, "projectId": base["projectId"], "asOf": day.isoformat(), "mode": "as_of" if as_of else "latest",
            "snapshotStatus": status, "stage": stage,
            "timeline": {"startDate": start.isoformat() if start else None, "endDate": today.isoformat()},
            "sites": {"type": "FeatureCollection", "features": features}, "activities": activities,
            "layers": {"baseMap": street, "satellite": sat}, "sources": sources}
