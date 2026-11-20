"""Reports already in the corpus, for the "pick a corpus report" way in, and for recognising an uploaded PDF that is
one of them. Every database access here is read-only; files are copied into the run's folder, never written back.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import requests

from procintel.core import blob, db, paths
from procintel.ingestion import doc_tables

SEARCH_LIMIT = 50


def search(query: str = "", limit: int = SEARCH_LIMIT) -> list[dict]:
    """Reports whose title, project or id contains `query` (all when empty), newest first: id, title, type, project,
    date, and whether the World Bank's text and the PDF address are known."""
    con = db.connect(read_only=True)
    try:
        like = f"%{query.strip().lower()}%"
        rows = con.execute("""
            SELECT doc_id, title, doc_type, project_id, CAST(doc_date AS VARCHAR), text IS NOT NULL AND length(text) > 0, pdf_url
            FROM documents
            WHERE lower(coalesce(title, '') || ' ' || coalesce(project_id, '') || ' ' || doc_id) LIKE ?
            ORDER BY doc_date DESC NULLS LAST LIMIT ?""", [like, limit]).fetchall()
    finally:
        con.close()
    return [{"doc_id": d, "title": t, "doc_type": ty, "project_id": p, "doc_date": dt[:10] if dt else None,
             "has_text": bool(has), "has_pdf": bool(url)} for d, t, ty, p, dt, has, url in rows]


def get(doc_id: str) -> dict | None:
    """One report: its description, the World Bank's text, and the PDF address."""
    con = db.connect(read_only=True)
    try:
        row = con.execute("SELECT doc_id, title, doc_type, project_id, CAST(doc_date AS VARCHAR), text, pdf_url FROM documents "
                          "WHERE doc_id = ?", [doc_id]).fetchone()
    finally:
        con.close()
    if row is None:
        return None
    d, t, ty, p, dt, text, url = row
    return {"doc_id": d, "title": t, "doc_type": ty, "project_id": p, "doc_date": dt[:10] if dt else None,
            "text": text or "", "pdf_url": url}


def copy_pdf(doc_id: str, pdf_url: str | None, out: Path) -> str:
    """Put the report's PDF at `out`: from the copy the pipeline already keeps when there is one, otherwise downloaded
    from the World Bank straight into the run's folder (the shared copy is not touched). Returns where it came from."""
    kept = blob.store().get(doc_tables.pdf_key(doc_id))
    if kept:
        out.write_bytes(kept)
        return "the pipeline's stored copy"
    if not pdf_url:
        raise RuntimeError("the report has no PDF address")
    r = requests.get(pdf_url, headers=doc_tables.UA, timeout=120)
    r.raise_for_status()
    if not r.content.startswith(b"%PDF"):
        raise RuntimeError(f"the PDF address did not return a PDF: {pdf_url}")
    out.write_bytes(r.content)
    return "downloaded from the World Bank"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def match_upload(digest: str) -> str | None:
    """The doc_id of the corpus report whose stored PDF has this SHA-256, if any: an uploaded file that is a report we
    already hold can then be compared with the World Bank's text. Hashes are cached in the debug folder, keyed by the
    stored file's size and time, so each stored PDF is hashed once."""
    cache_file = paths.DATA_DIR / "debug" / "_pdf_hashes.json"
    try:
        cache = json.loads(cache_file.read_text())
    except (OSError, ValueError):
        cache = {}
    found, changed = None, False
    store = blob.store()
    for key, modified in store.list(doc_tables.PDF_PREFIX + "/"):
        stamp = f"{modified.isoformat()}"
        entry = cache.get(key)
        if not entry or entry[0] != stamp:
            data = store.get(key)
            if data is None:
                continue
            cache[key] = entry = [stamp, sha256(data)]
            changed = True
        if entry[1] == digest:
            found = Path(key).stem
            break
    if changed:
        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps(cache))
    return found
