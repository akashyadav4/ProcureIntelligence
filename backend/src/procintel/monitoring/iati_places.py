"""Places of projects from the World Bank's IATI files, for the map: rows of table project_place (see procintel.monitoring.places).

The World Bank publishes its activities as IATI files, one per country (registry organisation "worldbank", datasets worldbank-ke,
worldbank-sb ...). Most activities list <location> elements with a coordinate, a place name and a GeoNames id. Checked 2026-12-09 on
Kenya and the Solomon Islands: every activity in those files has locations, all marked approximate (exactness 2), none of them a
structure; about 56% are administrative regions (their centre point) and about 37% populated places. Coverage is partial (Kenya: 75
activities in IATI, 282 projects in the Projects API). The project is the activity's id without the "44000-" prefix.

Each place gets a level that says how precise it is, most precise first when the map reads them:
    site     IATI location class 3 (a structure; none seen so far)
    place    class 2 (a populated place) and class 4 (another feature)
    region   class 1 (an administrative region: the point is its centre)
    country  the capital city (procintel.monitoring.places), the fallback for a project with nothing else
These are places of the PROJECT, not of one package.

    python -m procintel.monitoring.iati_places            # (re)build the IATI rows for every country that has projects
    python -m procintel.monitoring.iati_places KE SB      # only these countries

The rows are replaced per country, so a country whose file cannot be read keeps its earlier rows.
"""
from __future__ import annotations

import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from procintel.core import db, paths
from procintel.ingestion.wb_client import WBClient
from procintel.monitoring.places import ensure

DB_PATH = paths.DB_PATH
REGISTRY = "https://iatiregistry.org/api/3/action/package_search"
PREFIX = "IATI"
LEVELS = {"1": "region", "2": "place", "3": "site", "4": "place"}


def _repair(name: str) -> str:
    """Some IATI names were saved as UTF-8 and read as Latin-1 before they were published ("PishÄ«n" for "Pishīn"): undo that when the
    text really has that shape, otherwise keep the name."""
    if any(c in name for c in "ÃÄÅ"):
        try:
            return name.encode("latin-1").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            pass
    return name


def source(country: str, geonames: str | None) -> str:
    return f"{PREFIX} WB-{country} · GeoNames {geonames}" if geonames else f"{PREFIX} WB-{country}"


def parse(xml: str | bytes, country: str, wanted: set[str] | None = None) -> list[tuple]:
    """Rows (project_id, level, place, lat, lon, source, chunk_id) of one IATI file; only the projects in `wanted` when it is given."""
    root = ET.fromstring(xml)
    out, seen = [], set()
    for act in root.iter("iati-activity"):
        project = (act.findtext("iati-identifier") or "").strip().split("-")[-1]
        if not project or (wanted is not None and project not in wanted):
            continue
        for loc in act.findall("location"):
            pos = (loc.findtext("point/pos") or "").split()
            if len(pos) != 2:
                continue
            try:
                lat, lon = float(pos[0]), float(pos[1])
            except ValueError:
                continue
            if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
                continue
            cls = loc.find("location-class")
            level = LEVELS.get(cls.get("code") if cls is not None else "", "place")
            name = _repair((loc.findtext("name/narrative") or "").strip()) or f"{lat:.3f}, {lon:.3f}"
            gid = loc.find("location-id")
            key = (project, name, round(lat, 4), round(lon, 4))
            if key in seen:
                continue
            seen.add(key)
            out.append((project, level, name, lat, lon, source(country, gid.get("code") if gid is not None else None), None))
    return out


def fetch(client: WBClient, url: str) -> bytes:
    """One IATI file as bytes, so the XML parser reads its encoding from the file itself (reading it as text guesses ISO-8859-1 and
    turns "Kadıköy" into "KadÄ±kÃ¶y")."""
    r = client.s.get(url, timeout=client.timeout)
    r.raise_for_status()
    return r.content


def files(client: WBClient) -> dict[str, str]:
    """ISO2 country code -> address of that country's IATI file, from the registry (the dataset names end in the country code)."""
    d = client._get(REGISTRY, {"fq": "organization:worldbank", "rows": 300}, fresh=True)
    out = {}
    for ds in d.get("result", {}).get("results", []):
        code = ds["name"].rsplit("-", 1)[-1].upper()
        if len(code) == 2 and ds.get("resources"):
            out[code] = ds["resources"][0]["url"]
    return out


def build(db_path: Path = DB_PATH, client: WBClient | None = None, countries: list[str] | None = None, get=None) -> dict:
    """Replace the IATI rows of every country that has projects (or of `countries`); returns how many places were stored and
    which countries had no file or could not be read."""
    client = client or WBClient(cache=False)
    get = get or (lambda url: fetch(client, url))
    registry = files(client)
    con = db.connect(db_path)
    try:
        ensure(con)
        ids: dict[str, set[str]] = {}
        for pid, cc in con.execute("SELECT project_id, country_code FROM projects").fetchall():
            ids.setdefault(cc or "", set()).add(pid)
        stored, no_file, failed = 0, [], []
        for cc in sorted(c for c in ids if c and (not countries or c in countries)):
            if cc not in registry:
                no_file.append(cc)
                continue
            try:
                rows = parse(get(registry[cc]), cc, ids[cc])
            except Exception as e:      # a file that cannot be read keeps the country's earlier rows
                failed.append(f"{cc}: {e}"[:120])
                continue
            con.execute("DELETE FROM project_place WHERE source LIKE ?", [f"{PREFIX} WB-{cc} %"])
            con.execute("DELETE FROM project_place WHERE source = ?", [f"{PREFIX} WB-{cc}"])
            if rows:
                con.executemany("INSERT INTO project_place (project_id, level, place, lat, lon, source, chunk_id) VALUES (?, ?, ?, ?, ?, ?, ?)", rows)
            stored += len(rows)
        return {"stored": stored, "no_file": no_file, "failed": failed}
    finally:
        con.close()


if __name__ == "__main__":
    print(build(countries=[a.upper() for a in sys.argv[1:]] or None))
