"""The Data panel: the loaded gold tables, the project's public documents, and what a user added.

An added source stays private to the user who added it and never changes the map by itself. A link is fetched only from
the hosts in PROCINTEL_SOURCE_HOSTS (default worldbank.org), so the server cannot be used to reach other addresses.
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import uuid
from datetime import datetime, timezone
from urllib.parse import urlsplit

from procintel.core import db, paths
from procintel.portfolio import records

MAX_BYTES, MAX_ROWS, MAX_TEXT, MAX_PER_USER = 5_000_000, 5000, 200_000, 50
CATALOG = {     # table: title, type, category, what a row means
    "project_profile": ("World Bank projects", "record", "project", "One row per project: country, sector, amounts and dates."),
    "project_team": ("Project team leads", "record", "project", "The team leads of a project."),
    "project_theme": ("Project themes", "record", "project", "Themes of a project with their share."),
    "financing_view": ("Loans and credits", "record", "project", "Each loan or credit with its latest balance."),
    "package_view": ("Procurement packages", "record", "project", "Packages from notices and contract awards."),
    "contract_view": ("Contract awards", "record", "project", "Awarded contracts above the review threshold."),
    "location_view": ("Project locations", "geographic layer", "project", "Approximate points from the project record."),
    "plan_activity": ("Procurement plan activities", "record", "project", "Activities in the newest public procurement plans."),
    "plan_milestone": ("Procurement plan milestones", "record", "project", "Planned and actual date of each step of an activity."),
    "result_indicator": ("Results indicators", "indicator", "project", "Baseline, actual and target in each progress report."),
    "project_rating": ("Progress report ratings", "indicator", "project", "Ratings in each progress report."),
    "project_change": ("Restructurings and closing dates", "event", "project", "Restructurings and changes of the closing date."),
    "disbursement_plan": ("Disbursement plan", "indicator", "project", "Expected and paid disbursement by fiscal year."),
    "loan_balance": ("Loan balances by month", "indicator", "project", "Disbursed and undisbursed amount at each month end."),
    "site_progress": ("Reported physical progress", "record", "project", "Progress stated in a document, with its exact words."),
    "document": ("Project documents", "document", "project", "Public documents of a project, with their links."),
}
PRIVATE_FIELDS = {"email"}      # never listed or sampled, whichever table has them
HAS_LOCATION = {"location_view", "site_progress"}
LATITUDE, LONGITUDE = ("latitude", "lat", "y"), ("longitude", "lon", "lng", "long", "x")


class BadSource(ValueError):
    pass


def _connect():
    paths.APP_DB.parent.mkdir(parents=True, exist_ok=True)
    con = db.connect(paths.APP_DB)
    con.execute("CREATE TABLE IF NOT EXISTS user_sources (source_id VARCHAR PRIMARY KEY, username VARCHAR, added_at VARCHAR, "
                "entry JSON, content JSON)")
    return con


def _mine(username: str, source_id: str | None = None) -> list[tuple[dict, dict]]:
    con = _connect()
    try:
        found = con.execute("SELECT entry, content FROM user_sources WHERE username = ? AND (? IS NULL OR source_id = ?) "
                            "ORDER BY added_at", [username, source_id, source_id]).fetchall()
        return [(json.loads(a), json.loads(b)) for a, b in found]
    finally:
        con.close()


def _table(name: str, detail: bool) -> dict:
    title, kind, category, description = CATALOG[name]
    key = "project_id" in {r["column_name"] for r in records.rows(f"SELECT column_name FROM (DESCRIBE {name})")}
    total = records.rows(f"SELECT count(*) AS n, strftime(max(_ingested_at), '%Y-%m-%d') AS d FROM {name}")[0]
    entry = {"sourceId": name, "title": title, "description": description, "category": category, "type": kind,
             "provider": "World Bank", "dataDate": total["d"], "version": None, "records": total["n"],
             "available": total["n"] > 0, "hasLocation": name in HAS_LOCATION,
             "projectIds": [r["p"] for r in records.rows(f"SELECT DISTINCT project_id AS p FROM {name} ORDER BY 1")] if key else [],
             "associationBasis": "project", "access": "public",
             "limitations": ["Points are approximate."] if name == "location_view" else []}
    if detail:
        fields = records.rows(f"SELECT column_name AS name, column_type AS type FROM (DESCRIBE {name})")
        entry["fields"] = [f for f in fields if not f["name"].startswith("_") and f["name"] not in PRIVATE_FIELDS]
        entry["sample"] = [{k: v for k, v in row.items() if k not in PRIVATE_FIELDS} for row in records.table(name)[:5]]
    return entry


def catalog(username: str, source_id: str | None = None, q: str | None = None, category: str | None = None) -> dict | None:
    if source_id:
        if source_id in CATALOG:
            return {"sources": [_table(source_id, True)]}
        own = _mine(username, source_id)
        return {"sources": [{**own[0][0], "sample": own[0][1].get("rows", [])[:5], "excerpt": own[0][1].get("text", "")[:600] or None}]} if own else None
    found = [_table(name, False) for name in CATALOG] + [entry for entry, _ in _mine(username)]
    found = [s for s in found if (not category or s["category"] == category)
             and (not q or q.lower() in f"{s['sourceId']} {s['title']} {s['description']}".lower())]
    documents = []
    if q and category in (None, "project"):
        documents = records.rows("SELECT doc_id AS documentId, project_id AS projectId, title, doc_type AS type, published_on AS "
                                 "publishedOn, url FROM document WHERE contains(lower(title || ' ' || coalesce(doc_type, '')), ?) "
                                 "ORDER BY published_on DESC, doc_id LIMIT 25", [q.lower()])
    return {"sources": found, "documents": documents}


def _fetch(url: str) -> tuple[bytes, str]:
    import httpx
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as e:
        raise BadSource("the link is not a valid address") from e
    hosts = [h.strip().lower() for h in os.environ.get("PROCINTEL_SOURCE_HOSTS", "worldbank.org").split(",") if h.strip()]
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or port not in (None, 443) or not any(host == h or host.endswith("." + h) for h in hosts):
        raise BadSource(f"links must start with https:// and be on {', '.join(hosts)}; download the file and add it instead")
    body = b""
    try:
        with httpx.stream("GET", url, timeout=20, follow_redirects=False) as response:
            if response.status_code != 200:
                raise BadSource(f"the link answered with status {response.status_code}")
            for part in response.iter_bytes():
                body += part
                if len(body) > MAX_BYTES:
                    raise BadSource("the file is larger than 5 MB")
    except (httpx.HTTPError, httpx.InvalidURL) as e:
        raise BadSource("the link could not be read") from e
    return body, parts.path.rsplit("/", 1)[-1] or host


def _read(body: bytes, name: str) -> tuple[list[dict], str]:
    """(rows, text): a table gives rows, a document gives text."""
    if len(body) > MAX_BYTES:
        raise BadSource("the file is larger than 5 MB")
    kind = name.lower().rsplit(".", 1)[-1]
    if kind == "pdf" or body[:5] == b"%PDF-":
        from pypdf import PdfReader
        try:
            return [], "\n".join((page.extract_text() or "") for page in PdfReader(io.BytesIO(body)).pages)[:MAX_TEXT]
        except Exception as e:  # noqa: BLE001 - any damaged PDF is the user's to replace
            raise BadSource("the PDF could not be read") from e
    try:
        text = body.decode("utf-8-sig")
    except UnicodeDecodeError as e:
        raise BadSource("use a UTF-8 csv, json, geojson, txt or md file, or a pdf") from e
    if kind in ("json", "geojson"):
        try:
            data = json.loads(text)
        except (ValueError, RecursionError) as e:
            raise BadSource("the JSON could not be read") from e
        if isinstance(data, dict) and data.get("type") == "FeatureCollection":
            rows = []
            features = data.get("features") or []
            if not isinstance(features, list):
                raise BadSource("the GeoJSON needs a list of features")
            for feature in features[:MAX_ROWS]:
                properties, shape = (feature.get("properties") or {}, feature.get("geometry") or {}) if isinstance(feature, dict) else (0, 0)
                if not isinstance(properties, dict) or not isinstance(shape, dict):
                    raise BadSource("each GeoJSON feature needs properties and a geometry")
                row, point = dict(properties), shape.get("coordinates")
                if shape.get("type") == "Point":
                    if not isinstance(point, list) or len(point) < 2:
                        raise BadSource("a GeoJSON point needs two coordinates")
                    row["longitude"], row["latitude"] = shape["coordinates"][:2]
                rows.append(row)
            return rows, ""
        rows = data if isinstance(data, list) else [data]
        if not all(isinstance(r, dict) for r in rows):
            raise BadSource("the JSON must be a list of records")
        return rows[:MAX_ROWS], ""
    if kind == "csv":
        try:
            return [dict(r) for _, r in zip(range(MAX_ROWS), csv.DictReader(io.StringIO(text)))], ""
        except csv.Error as e:
            raise BadSource("the CSV could not be read; a field may be longer than 131,072 characters") from e
    if kind in ("txt", "md"):
        return [], text[:MAX_TEXT]
    raise BadSource("use a csv, json, geojson, txt, md or pdf file")


def _number(value) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError, OverflowError):
        return None


def _recognise(rows: list[dict], text: str) -> dict:
    names = list(dict.fromkeys(str(k) for r in rows[:200] for k in r))
    lat = next((n for n in names if n.lower() in LATITUDE), None)
    lon = next((n for n in names if n.lower() in LONGITUDE), None)
    points = 0
    if lat and lon:
        for r in rows:
            y, x = _number(r.get(lat)), _number(r.get(lon))
            points += y is not None and x is not None and -90 <= y <= 90 and -180 <= x <= 180
    everything = text or json.dumps(rows, default=str)
    lower = everything.lower()
    known = {r["p"] for r in records.rows("SELECT project_id AS p FROM project_profile")}
    mentioned = set(re.findall(r"\bP\d{6}\b", everything))
    references = [r for r in records.rows("SELECT package_id AS id, reference AS ref FROM package_view WHERE reference IS NOT NULL")
                  if len(r["ref"]) > 8 and r["ref"].lower() in lower]
    places = [r["n"] for r in records.rows("SELECT DISTINCT name AS n FROM location_view ORDER BY 1")
              if re.search(rf"\b{re.escape(r['n'].lower())}\b", lower)]
    return {"fields": [{"name": n, "type": "number" if all(_number(r.get(n)) is not None for r in rows[:200] if r.get(n) not in (None, ""))
                        else "text"} for n in names],
            "dates": sorted(set(re.findall(r"\b(?:19|20)\d{2}-\d{2}-\d{2}\b", everything)))[:50],
            "projectIds": sorted(mentioned & known), "packageIds": sorted(r["id"] for r in references),
            "placesMentioned": places, "unresolved": sorted(mentioned - known), "rowsWithCoordinates": points}


def add(username: str, title: str | None, body: bytes | None = None, name: str | None = None, url: str | None = None) -> dict:
    if (body is None) == (url is None):
        raise BadSource("send a file or a link, not both")
    if len(_mine(username)) >= MAX_PER_USER:
        raise BadSource(f"you already have {MAX_PER_USER} sources; remove one first")
    if url is not None:
        body, name = _fetch(url)
    rows, text = _read(body, name or "")
    try:        # what cannot be stored and sent back: infinite numbers, broken characters, very deep nesting
        content = json.dumps({"rows": rows, "text": text}, default=str, allow_nan=False)
        json.dumps({"rows": rows, "text": text, "title": title}, default=str, ensure_ascii=False).encode()
    except (ValueError, RecursionError) as e:
        raise BadSource("it holds values that cannot be stored, such as infinite numbers, broken characters or very deep nesting") from e
    if not rows and not text.strip():
        raise BadSource("nothing readable was found in it")
    found = _recognise(rows, text)
    linked = bool(found["projectIds"] or found["packageIds"] or found["rowsWithCoordinates"])
    limits = []
    if not found["rowsWithCoordinates"]:
        limits.append("It has no coordinates. A place it mentions is not a location of the data.")
    if not linked:
        limits.append("No link to a known project or package was found. Say how it relates to the map.")
    if rows and len(rows) == MAX_ROWS:
        limits.append(f"Only the first {MAX_ROWS} rows were kept.")
    if text and len(text) == MAX_TEXT:
        limits.append("Only the first part of the text was kept.")
    entry = {"sourceId": f"my-{uuid.uuid4().hex[:12]}", "title": (title or name or "My data")[:200], "description": "Added by you.",
             "category": "my data", "type": "dataset" if rows else "document", "provider": "you", "dataDate": None, "version": None,
             "records": len(rows) or None, "available": True, "hasLocation": found["rowsWithCoordinates"] > 0,
             "projectIds": found["projectIds"], "associationBasis": "ids found in the content" if linked else None,
             "access": "private to you", "url": url, "limitations": limits, "fields": found["fields"]}
    con = _connect()
    try:
        con.execute("INSERT INTO user_sources VALUES (?, ?, ?, ?, ?)",
                    [entry["sourceId"], username, datetime.now(timezone.utc).isoformat(), json.dumps(entry),
                     content])
    finally:
        con.close()
    return {"source": entry, "recognised": found, "status": "ready" if linked else "needs_clarification",
            "limitations": limits, "mapChanged": False}


def remove(username: str, source_id: str) -> bool:
    if not _mine(username, source_id):
        return False
    con = _connect()
    try:
        con.execute("DELETE FROM user_sources WHERE username = ? AND source_id = ?", [username, source_id])
    finally:
        con.close()
    return True
