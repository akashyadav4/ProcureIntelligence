"""Where a package is, as far as the data says (GET /packages/{id}/map).

No package has site coordinates. The points are the locations of its PROJECT: those whose name appears in the package's
description, else all of them, and each is marked with scope "project". There are no activities and no satellite scenes.
The browser fetches map tiles from a public tile service: only tile numbers go out. Change it with PROCINTEL_MAP_STREET_URL."""
from __future__ import annotations

import os
import re
from datetime import date

from procintel.packages import record
from procintel.portfolio import records
from procintel.workspace import facts

RECORD = "package-record"
PLACES = "project-locations"
STREET = ("https://tile.openstreetmap.org/{z}/{x}/{y}.png", "© OpenStreetMap contributors", 19)


def _places(package: dict) -> tuple[list[dict], str | None]:
    if not facts.has_table("location_view"):
        return [], None
    rows = [r for r in records.table("location_view", [package["project_id"]])
            if r["latitude"] is not None and r["longitude"] is not None]
    text = (package["description"] or "").lower()
    named = [r for r in rows if any(len(word) > 3 and re.search(rf"\b{re.escape(word)}\b", text) for word in
                                    [(r["name"] or "").lower().replace("sub-location", "").replace("location", "").strip()])]
    if named:
        return named, "Project location whose name appears in the package description"
    return rows, "Location of the project, not of this package" if rows else None


def snapshot(package_id: str, as_of: date | None, include_satellite: bool, today: date | None = None) -> dict | None:
    found = record.find(package_id)
    if not found:
        return None
    package, _ = found
    today = today or date.today()
    day = as_of or today
    known = record.dates(package, record.plan_steps(package))
    past = sorted(d for d in known.values() if d and d <= today.isoformat())
    start = past[0] if past else None
    places, basis = _places(package)
    features = [{"type": "Feature", "id": r["location_id"],
                 "geometry": {"type": "Point", "coordinates": [r["longitude"], r["latitude"]]},
                 "properties": {"name": r["name"] or "Project location", "kind": "site", "scope": "project",
                                "precision": r["precision"] or "unknown", "basis": basis, "sourceIds": [PLACES]}}
                for r in places]
    sources = [{"id": RECORD, "label": "World Bank procurement record of the package", "url": package["url"],
                "recordedAt": None}]
    if features:
        sources.append({"id": PLACES, "label": "World Bank project locations", "url": None, "recordedAt": None})
    status = "available" if features else "partial"
    stage = {"code": "unknown", "effectiveOn": None, "sourceIds": []}
    if start and day.isoformat() < start:       # before anything is known about the package: no history to show
        status, features, sources = "unavailable", [], sources[:1]
    else:
        for code, key in (("completed", "completed"), ("contract", "signed"), ("bidding", "tender")):
            if known[key] and known[key] <= day.isoformat():
                stage = {"code": code, "effectiveOn": known[key], "sourceIds": [RECORD]}
                break
    satellite = {"status": "not_requested", "layer": None, "reason": None}
    if include_satellite:
        satellite = {"status": "unavailable", "layer": None,
                     "reason": "no_usable_scene" if features else "no_mapped_locations"}
    return {"packageId": package_id, "projectId": package["project_id"], "asOf": day.isoformat(),
            "mode": "as_of" if as_of else "latest", "snapshotStatus": status, "stage": stage,
            "timeline": {"startDate": start, "endDate": today.isoformat()},
            "sites": {"type": "FeatureCollection", "features": features}, "activities": [],
            "layers": {"baseMap": {"id": "street",
                                   "tileUrlTemplate": os.environ.get("PROCINTEL_MAP_STREET_URL") or STREET[0],
                                   "attribution": STREET[1], "maxZoom": STREET[2]}, "satellite": satellite},
            "sources": sources}
