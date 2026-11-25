"""Every document the World Bank has published for a project, read from its public documents API (WDS) when asked.

The data we hold has four kinds of document per project (status reports, completion reports, restructuring papers, project media). The World
Bank lists many more for the same project (procurement plans, the appraisal document, agreements, environmental and social plans, audits ...).
This module asks for that list on demand: it stores nothing, reads and processes no document, and marks which ones we also hold.

The answer is kept in the process for PROCINTEL_PUBLISHED_DOCS_SECONDS (default 3600; 0 = always ask), so a project page does not call the World Bank
each time. When the World Bank cannot be reached the caller gets the documents we hold and `complete: false`, never an error page.
"""
from __future__ import annotations

import os
import threading
import time
from datetime import datetime, timezone
from typing import Any

import requests

from procintel.core import db
from procintel.ingestion.wb_client import SEARCH, UA
from procintel.projects import catalog

WDS = f"{SEARCH}/v3/wds"
FIELDS = "id,docty,docdt,display_title,pdfurl,txturl,url,projectid"
PAGE = 100
MAX_DOCUMENTS = 1000          # a project with more than this has its newest ones listed (WDS pages are 100 at most)
TIMEOUT = 12
MAX_ENTRIES = 256
_lock = threading.Lock()
_cache: dict[str, tuple[float, list[dict]]] = {}


def ttl() -> float:
    try:
        return float(os.environ.get("PROCINTEL_PUBLISHED_DOCS_SECONDS", "3600"))
    except ValueError:
        return 3600.0


def _fetch(project_id: str) -> list[dict]:
    """Every WDS document of the project, newest first. Raises requests.RequestException / ValueError when the World Bank cannot be read."""
    out: list[dict] = []
    while len(out) < MAX_DOCUMENTS:
        r = requests.get(WDS, params={"format": "json", "proid": project_id, "rows": PAGE, "os": len(out), "fl": FIELDS, "srt": "docdt", "order": "desc"},
                         headers={"User-Agent": UA}, timeout=TIMEOUT)
        r.raise_for_status()
        body = r.json()
        batch = [v for k, v in body.get("documents", {}).items() if k != "facets" and isinstance(v, dict)]
        out += [d for d in batch if str(d.get("projectid", project_id)).upper() == project_id.upper() or not d.get("projectid")]
        if not batch or len(out) >= int(body.get("total", 0)):
            break
    return out


def _shape(d: dict, held: set[str]) -> dict:
    when = (d.get("docdt") or "")[:10] or None
    doc_id = str(d.get("id"))
    return {"docId": doc_id, "type": d.get("docty"), "title": d.get("display_title"), "date": when, "pdfUrl": d.get("pdfurl") or None,
            "textUrl": d.get("txturl") or None, "pageUrl": d.get("url") or None, "held": doc_id in held}


def _published(project_id: str) -> list[dict] | None:
    """The raw list, from the cache or the World Bank; None when it cannot be read."""
    seconds, now = ttl(), time.monotonic()
    with _lock:
        hit = _cache.get(project_id)
        if hit and hit[0] > now:
            return hit[1]
    try:
        docs = _fetch(project_id)
    except (requests.RequestException, ValueError):
        return None
    if seconds > 0:
        with _lock:
            _cache[project_id] = (now + seconds, docs)
            while len(_cache) > MAX_ENTRIES:
                _cache.pop(next(iter(_cache)))
    return docs


def clear() -> None:
    with _lock:
        _cache.clear()


def project_documents(project_id: str, doc_type: str | None = None, limit: int = 100, offset: int = 0) -> dict[str, Any] | None:
    """All documents of a project: those the World Bank lists plus any we hold that it does not. None when we have no such project."""
    con = db.connect(read_only=True)
    try:
        if not con.execute("SELECT 1 FROM project WHERE project_id = ?", [project_id]).fetchone():
            return None
        ours = catalog.project_documents(con, project_id)
    finally:
        con.close()
    held = {d["docId"] for d in ours}
    listed = _published(project_id)
    if listed is None:        # World Bank unreachable: what we hold, said plainly
        docs = [d | {"pageUrl": None, "held": True} for d in ours]
    else:
        docs = [_shape(d, held) for d in listed]
        seen = {d["docId"] for d in docs}
        docs += [d | {"pageUrl": None, "held": True} for d in ours if d["docId"] not in seen]   # ours but not listed by the World Bank: keep them
    docs.sort(key=lambda d: (d["date"] or "", d["docId"]), reverse=True)
    by_type: dict[str, int] = {}
    for d in docs:
        by_type[d["type"] or "Other"] = by_type.get(d["type"] or "Other", 0) + 1
    if doc_type:
        docs = [d for d in docs if (d["type"] or "").lower() == doc_type.strip().lower()]
    return {"projectId": project_id, "total": len(docs), "limit": limit, "offset": offset, "heldCount": sum(d["held"] for d in docs),
            "byType": dict(sorted(by_type.items(), key=lambda kv: (-kv[1], kv[0]))), "complete": listed is not None,
            "source": "World Bank documents API" if listed is not None else "held data only (World Bank not reachable)",
            "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "documents": docs[offset:offset + limit]}
