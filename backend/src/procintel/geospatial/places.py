"""Which mapped places a procurement activity relates to. Never a work site: only that the description names the place, or
that the agency serves it."""
from __future__ import annotations

import re

# water companies of this programme and the county they are named after or serve
AGENCY_PLACE = {"WAJWASCO": "wajir", "GAWASCO": "garissa", "KWAWASCO": "kwale", "KIMAWASCO": "kilifi", "MAWASCO": "kilifi",
                "TAVEVO": "taita taveta", "MOWASCO": "mombasa", "LAWASCO": "lamu"}


def short(name: str) -> str:
    return re.sub(r"\s+(district|county|sub-location)$", "", name.lower())


def relationships(packages: list[dict], locations: list[dict]) -> list[dict]:
    by_project: dict[str, list[dict]] = {}
    for x in locations:
        by_project.setdefault(x["project_id"], []).append(x)
    out = []
    for k in packages:
        text = (k["description"] or "").lower()
        for x in by_project.get(k["project_id"], []):
            name = short(x["name"])
            named = re.search(rf"\b{re.escape(name)}\b", text) is not None
            if named or AGENCY_PLACE.get(k["agency"]) == name:
                out.append({"fromType": "package", "fromId": k["package_id"], "toType": "location", "toId": x["location_id"],
                            "type": "named_in_description" if named else "agency_service_area", "basis": "inferred",
                            "evidenceId": k["evidence_id"],
                            "limitation": "Relates the activity to an area. It is not the place where the work is."})
    return out


def area_status(statements: set[str]) -> str:
    """Of an area some document speaks about. Finished works do not make the whole area complete."""
    return "some_work_completed" if statements == {"completed"} else "in_progress"
