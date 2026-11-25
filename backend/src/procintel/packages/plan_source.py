"""The latest public procurement plan of a project, as text.

The plan is found in the World Bank's list of the project's published documents (procintel.projects.published), newest first, and read from
its text file, or from its PDF when there is no text file. Nothing is stored: the text is kept in the process for
PROCINTEL_PUBLISHED_DOCS_SECONDS (default 3600) so that asking about several packages of one project reads the plan once.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass

import requests

from procintel.ingestion.wb_client import UA
from procintel.plancheck import reader
from procintel.projects import published

TIMEOUT = 40
MAX_BYTES = 40 * 2**20
MAX_ENTRIES = 8
_lock = threading.Lock()
_cache: dict[str, tuple[float, "Plan"]] = {}


class PlanUnavailable(RuntimeError):
    """The project has no public procurement plan we can read (HTTP 422)."""


@dataclass(frozen=True)
class Plan:
    doc_id: str
    title: str | None
    date: str | None
    url: str                  # the page a person opens: the PDF when there is one
    text: str
    format: str               # txt or pdf


def _get(url: str) -> bytes:
    r = requests.get(url, headers={"User-Agent": UA}, timeout=TIMEOUT, stream=True)
    r.raise_for_status()
    body = r.raw.read(MAX_BYTES + 1, decode_content=True)
    if len(body) > MAX_BYTES:
        raise ValueError("the plan is larger than the limit")
    return body


def _read(doc: dict) -> Plan:
    errors = []
    for key, fmt in (("textUrl", "txt"), ("pdfUrl", "pdf")):
        url = doc.get(key)
        if not url:
            continue
        try:
            body = _get(url)
            text = body.decode("utf-8", "replace") if fmt == "txt" else reader.read("plan.pdf", body)
        except (requests.RequestException, ValueError) as e:
            errors.append(f"{fmt}: {type(e).__name__}")
            continue
        if len(text.strip()) >= 200:
            return Plan(doc["docId"], doc.get("title"), doc.get("date"), doc.get("pdfUrl") or url, text, fmt)
        errors.append(f"{fmt}: no readable text")
    raise PlanUnavailable("the latest public procurement plan could not be read (" + ("; ".join(errors) or "it has no file link") + ")")


def latest_plan(project_id: str) -> Plan:
    """The newest procurement plan the World Bank lists for the project. PlanUnavailable when there is none or it cannot be read."""
    found = published.project_documents(project_id, "Procurement Plan", limit=5)
    docs = (found or {}).get("documents") or []
    if not docs:
        raise PlanUnavailable("the project has no public procurement plan in the World Bank's documents list")
    doc = docs[0]
    seconds, now = published.ttl(), time.monotonic()
    with _lock:
        hit = _cache.get(doc["docId"])
        if hit and hit[0] > now:
            return hit[1]
    plan = _read(doc)
    if seconds > 0:
        with _lock:
            _cache[doc["docId"]] = (now + seconds, plan)
            while len(_cache) > MAX_ENTRIES:
                _cache.pop(next(iter(_cache)))
    return plan


def clear() -> None:
    with _lock:
        _cache.clear()
