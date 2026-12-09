"""Where a project is, for the map: table project_place (project_id, level, place, lat, lon, source, chunk_id).

Level "country" is the fallback every project gets: the Projects API gives no locations (its `locations` field is empty for
every tracked project, checked 2026-10-31 and 2026-12-09), so a project is pinned at its country's capital as the World Bank country
API gives it (latitude/longitude of the capital city), and the map says it is country level. More precise rows come from the World
Bank's IATI files (procintel.monitoring.iati_places: levels region, place, site); a district or a site named in a report could be added
the same way later (chunk_id then names the passage). build() only replaces the country rows.

    python -m procintel.monitoring.places        # (re)build the country rows
"""
from __future__ import annotations

from pathlib import Path

from procintel.core import db, paths
from procintel.ingestion.wb_client import INDICATORS, WBClient

DB_PATH = paths.DB_PATH
SAME_SPOT = 0.15      # degrees (about 15 km): a place this close to the capital is the capital
SOURCE = "World Bank country API: capital city"


def ensure(con) -> None:
    con.execute("""CREATE TABLE IF NOT EXISTS project_place (project_id VARCHAR, level VARCHAR, place VARCHAR, lat DOUBLE,
                   lon DOUBLE, source VARCHAR, chunk_id VARCHAR)""")


def countries(client: WBClient | None = None) -> dict[str, dict]:
    """ISO2 code -> {name, capital, lat, lon} for every country with a capital (aggregates have none)."""
    d = (client or WBClient())._get(f"{INDICATORS}/country", {"format": "json", "per_page": 400})
    out = {}
    for c in (d[1] if isinstance(d, list) and len(d) > 1 else []):
        try:
            lat, lon = float(c["latitude"]), float(c["longitude"])
        except (TypeError, ValueError, KeyError):
            continue
        out[c["iso2Code"]] = {"name": c["name"], "capital": c["capitalCity"], "lat": lat, "lon": lon}
    return out


def build(db_path: Path = DB_PATH, client: WBClient | None = None) -> dict:
    """Country rows for every tracked project; returns how many were pinned and which country codes had no capital
    (regional and multi-country projects)."""
    where = countries(client)
    con = db.connect(db_path)
    try:
        ensure(con)
        con.execute("DELETE FROM project_place WHERE level = 'country'")
        rows, missing = [], set()
        for pid, code in con.execute("SELECT project_id, country_code FROM projects").fetchall():
            c = where.get(code or "")
            if not c:
                missing.add(code)
                continue
            rows.append((pid, "country", f"{c['capital']}, {c['name']}", c["lat"], c["lon"], SOURCE, None))
        if rows:
            con.executemany("INSERT INTO project_place (project_id, level, place, lat, lon, source, chunk_id) VALUES (?, ?, ?, ?, ?, ?, ?)", rows)
        return {"pinned": len(rows), "no_location": sorted(m for m in missing if m)}
    finally:
        con.close()


def of_projects(project_ids: list[str], db_path: Path = DB_PATH) -> dict[str, list[dict]]:
    """project_id -> its places (most precise level first); {} when the table was never built."""
    con = db.connect(db_path, read_only=True)
    try:
        if not con.execute("SELECT 1 FROM information_schema.tables WHERE table_name = 'project_place'").fetchone():
            return {}
        out: dict[str, list[dict]] = {}
        for pid, level, place, lat, lon, source, chunk_id in con.execute(
                """SELECT project_id, level, place, lat, lon, source, chunk_id FROM project_place
                   WHERE project_id IN (SELECT unnest(?)) ORDER BY project_id, CASE level WHEN 'site' THEN 0 WHEN 'place' THEN 1 WHEN 'region' THEN 2 WHEN 'country' THEN 9 ELSE 5 END, place""",
                [project_ids]).fetchall():
            out.setdefault(pid, []).append({"level": level, "place": place, "lat": lat, "lon": lon, "source": source,
                                            "chunkId": chunk_id})
        return out
    finally:
        con.close()


def best(rows: list[dict]) -> dict | None:
    """The ONE place that stands for a project on a map, from its rows (most precise first, as of_projects gives them): when several
    rows share the best level, their centre (mean latitude and longitude), named after them, with `count` saying how many; a single
    row as it is. None when the project has no place. The map APIs give this one coordinate, never the list."""
    if not rows:
        return None
    top = [r for r in rows if r["level"] == rows[0]["level"]]
    capital = next((r for r in rows if r["level"] == "country"), None)
    if capital and top[0] is not capital and all(abs(r["lat"] - capital["lat"]) <= SAME_SPOT and abs(r["lon"] - capital["lon"]) <= SAME_SPOT for r in top):
        return {**capital, "count": 1}      # the "place" is the capital itself (many projects list only that): not more precise, so not called so
    if len(top) == 1:
        return {**top[0], "count": 1}
    names = ", ".join(r["place"] for r in top[:3]) + (f" and {len(top) - 3} more" if len(top) > 3 else "")
    return {"level": top[0]["level"], "place": f"Centre of {len(top)} {top[0]['level']}s: {names}",
            "lat": sum(r["lat"] for r in top) / len(top), "lon": sum(r["lon"] for r in top) / len(top),
            "source": top[0]["source"] if len({r["source"] for r in top}) == 1 else f"{top[0]['source']} and {len(top) - 1} more",
            "chunkId": None, "count": len(top)}


if __name__ == "__main__":
    print(build())
