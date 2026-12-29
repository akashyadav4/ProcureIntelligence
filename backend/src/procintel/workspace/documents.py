"""Source documents: the loaded public list, each user's links and tags on them, and files a user uploads.
The contents of the public documents are not loaded. Their passages are only the quotes the data itself holds."""
from __future__ import annotations

import re
import uuid
from pathlib import Path

from procintel.core import paths
from procintel.portfolio import records
from procintel.workspace import facts, store
from procintel.workspace.errors import Problem, invalid

LINK = "document_link"
MAX_FILE = 20 * 1024 * 1024
FILE_TYPES = {".pdf", ".docx", ".xlsx", ".csv", ".json", ".geojson", ".txt"}
_SELECT = ("SELECT doc_id, project_id, doc_type, title, strftime(published_on, '%Y-%m-%d') AS published_on, url, "
           "strftime(_ingested_at, '%Y-%m-%d') AS loaded_on FROM document")


def _links(user: str) -> dict[str, dict]:
    return {x["document_id"]: x for x in store.all_of(LINK, user)}


def _summary(row: dict, link: dict) -> dict:
    return {"id": row["doc_id"], "name": row["title"] or row["doc_type"] or row["doc_id"], "format": "document",
            "plan_id": link.get("plan_id"), "project_id": row["project_id"], "tags": link.get("tags", []),
            "updated_at": f"{row['published_on'] or row['loaded_on']}T00:00:00Z", "type": row["doc_type"],
            "url": row["url"]}


def _all() -> list[dict]:
    if not facts.has_table("document"):
        return []
    return records.rows(_SELECT + " ORDER BY published_on DESC NULLS LAST, doc_id")


def listing(user: str, plan_id: str | None, tag: str | None, q: str | None, cursor: str | None, limit: int) -> dict:
    links = _links(user)
    words = (q or "").lower().split()
    found = []
    for row in _all():
        item = _summary(row, links.get(row["doc_id"], {}))
        text = f"{item['name']} {item['type']} {item['id']} {item['project_id']}".lower()
        if ((plan_id and item["plan_id"] != plan_id) or (tag and tag not in item["tags"])
                or not all(w in text for w in words)):
            continue
        found.append(item)
    return store.page(found, cursor, limit)


def row(document_id: str) -> dict:
    found = records.rows(_SELECT + " WHERE doc_id = ?", [document_id]) if facts.has_table("document") else []
    if not found:
        raise Problem(404, "not_found", "No such document")
    return found[0]


def _passages(document_id: str) -> list[dict]:
    if not facts.has_table("site_progress"):
        return []
    found = records.rows("SELECT quote, pdf_page FROM site_progress WHERE doc_id = ? AND quote IS NOT NULL "
                         "ORDER BY pdf_page, fact_no", [document_id])
    return [{"locator": f"Page {r['pdf_page']}" if r["pdf_page"] else "Page not recorded", "text": r["quote"]}
            for r in found]


def get(user: str, document_id: str) -> dict:
    return {**_summary(row(document_id), _links(user).get(document_id, {})), "passages": _passages(document_id),
            "original_language": None, "translated": False, "extension_id": None}


def change(user: str, document_id: str, changes: dict) -> dict:
    row(document_id)
    if "tags" in changes and changes["tags"] is None:
        raise invalid("tags", "cannot be null")
    if changes.get("plan_id"):
        store.get("plan", user, changes["plan_id"])
    with store.locked():
        held = _links(user).get(document_id)
        if held:
            store.update(LINK, user, held["id"], changes)
        else:
            store.create(LINK, user, {"document_id": document_id, "plan_id": None, "tags": [], **changes})
    return get(user, document_id)


def folder() -> Path:
    return paths.DATA_DIR / "files"


def save_file(user: str, name: str, content: bytes) -> dict:
    name = re.sub(r"[\x00-\x1f]", "", name.replace("\\", "/").rsplit("/", 1)[-1]).strip()[:200]
    if not name or not content:
        raise invalid("file", "send a file with a name and some content")
    if len(content) > MAX_FILE:
        raise Problem(413, "too_large", f"A file may be at most {MAX_FILE // (1024 * 1024)} MB")
    if Path(name).suffix.lower() not in FILE_TYPES:
        raise Problem(415, "unsupported_type", "Send one of: " + ", ".join(sorted(t[1:] for t in FILE_TYPES)))
    stored = uuid.uuid4().hex       # the name on disk never comes from the caller
    folder().mkdir(parents=True, exist_ok=True)
    (folder() / stored).write_bytes(content)
    saved = store.create("file", user, {"name": name, "size_bytes": len(content), "stored": stored})
    return {"file_id": saved["id"], "name": name, "size_bytes": len(content)}
