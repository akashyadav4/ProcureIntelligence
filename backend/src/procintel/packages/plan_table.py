"""The planned and actual dates of one package, read from the table of the public procurement plan (the World Bank's STEP plan, as a PDF).

Each package is a row of the table; its header names the milestones (draft documents, notice, documents issued, opening, evaluation report and
recommendation for award, signed contract, contract completion; consulting packages have terms of reference, expression of interest and so on) and
every milestone has a Planned and an Actual column. The columns are read by position (pdfplumber), so a blank cell stays blank and no date is
guessed. Nothing here calls a model. A plan that is a scan, or whose table cannot be read, gives no row (the caller falls back to the model).
"""
from __future__ import annotations

import io
import re
import threading
import time
from datetime import date

import requests

from procintel.ingestion.wb_client import UA
from procintel.projects import published

MAX_PAGES = 200
MAX_BYTES = 40 * 2**20
TIMEOUT = 40
MAX_ENTRIES = 8
MAX_SPILL = 4          # lines of the row above that may be drawn into a row's first cell
_lock = threading.Lock()
_cache: dict[str, tuple[float, list[dict]]] = {}

# header words (spaces removed, lower case) -> milestone; the first match wins, so the more specific words come first
MILESTONES = (("completion", "contractcompletion"), ("signing", "signedcontract"), ("evaluation", "bidevaluationreport"),
              ("evaluation", "combinedevaluation"), ("opening", "opening"), ("documents_issued", "asissued"), ("notice", "notice"),
              ("notice", "invitationto"), ("draft_documents", "draftbiddingdoc"), ("draft_documents", "termsofreference"))
LABELS = {"draft_documents": "Draft bidding documents or terms of reference", "notice": "Tender notice or invitation",
          "documents_issued": "Bidding documents or request for proposals issued", "opening": "Bid or proposal opening",
          "evaluation": "Evaluation report and recommendation for award", "signing": "Contract signed", "completion": "Contract completion"}


def _flat(s) -> str:
    return re.sub(r"\s+", "", s or "")


def _milestone(header: str) -> str | None:
    h = _flat(header).lower()
    return next((key for key, word in MILESTONES if word in h), None)


def _date(s) -> date | None:
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", _flat(s))
    if not m:
        return None
    try:
        return date(int(m[1]), int(m[2]), int(m[3]))
    except ValueError:
        return None


def _ref(cell) -> str:
    """The activity reference of a row's first cell: the text before ' / <description>'."""
    return _flat(re.split(r"\s/\s|\n/", cell or "", maxsplit=1)[0]).upper()


def _description(cell) -> str:
    parts = re.split(r"\s/\s|\n/", cell or "", maxsplit=1)
    return _joined(parts[1]) if len(parts) > 1 else ""


def _joined(cell) -> str:
    """A cell's words. A long word is wrapped inside the cell without a hyphen ("Internationa / l"), so lines are joined as they are."""
    return re.sub(r"[ \t]+", " ", (cell or "").replace("\n", "")).strip()


def find(rows: list[dict], activity_ref: str) -> list[dict]:
    """The rows of one package. When the description above is too long for its box, its last lines are drawn into this row's first cell, so the reference may
    start a few lines down: a row also matches when its cell, without its first lines, starts with exactly this reference."""
    want = _flat(activity_ref).upper()
    exact = [r for r in rows if r["ref"] == want]
    if exact:
        return exact
    out = []
    for r in rows:
        lines = r["first_cell"].split("\n")
        for i in range(1, min(len(lines), MAX_SPILL + 1)):
            rest = "\n".join(lines[i:])
            if _ref(rest) == want:
                out.append(r | {"ref": want, "description": _description(rest)})
                break
    return out


def read_rows(pdf_bytes: bytes) -> list[dict]:
    """The rows of every package table in the plan (rows_of)."""
    import pdfplumber
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        return rows_of(table for page in pdf.pages[:MAX_PAGES] for table in page.extract_tables())


def rows_of(tables) -> list[dict]:
    """[{"ref": "CWSIP/W1-LOT1ANDLOT2", "description": ..., "cells": {column title: text}, "milestones": {key: {"planned": date|None, "actual": date|None}}}] for
    every package row. `cells` holds the columns that are not milestones, as written; a header carries on to the tables after it."""
    rows, header = [], None
    for table in tables:
        for r in table:
            if r and "activityreference" in _flat(r[0]).lower():
                header = r
                continue
            if header is None or not r or not r[0] or len(r) != len(header):
                continue
            cols = {}
            for i, h in enumerate(header):
                key = _milestone(h) if h else None
                if key and key not in cols:
                    cols[key] = i
            if not cols:
                continue
            ms = {}
            for key, i in cols.items():
                planned = _date(r[i])
                actual = _date(r[i + 1]) if i + 1 < len(r) and not header[i + 1] else None     # the Actual column has no header text of its own
                ms[key] = {"planned": planned, "actual": actual}
            cells = {_flat(h): _joined(c) for h, c in zip(header, r) if h and not _milestone(h)}
            rows.append({"ref": _ref(r[0]), "first_cell": r[0], "description": _description(r[0]), "cells": cells, "milestones": ms})
    return rows


def _fetch(url: str) -> bytes:
    r = requests.get(url, headers={"User-Agent": UA}, timeout=TIMEOUT, stream=True)
    r.raise_for_status()
    body = r.raw.read(MAX_BYTES + 1, decode_content=True)
    if len(body) > MAX_BYTES:
        raise ValueError("the plan is larger than the limit")
    return body


def table(doc_id: str, pdf_url: str) -> list[dict] | None:
    """Every package row of the plan, or None when the PDF or its table cannot be read. The parsed table is kept."""
    seconds, now = published.ttl(), time.monotonic()
    with _lock:
        hit = _cache.get(doc_id)
    rows = hit[1] if hit and hit[0] > now else None
    if rows is None:
        try:
            rows = read_rows(_fetch(pdf_url))
        except Exception:   # noqa: BLE001 - a scan, a damaged file or no library: the caller falls back
            return None
        if seconds > 0:
            with _lock:
                _cache[doc_id] = (now + seconds, rows)
                while len(_cache) > MAX_ENTRIES:
                    _cache.pop(next(iter(_cache)))
    return rows


def package_row(doc_id: str, pdf_url: str, activity_ref: str) -> dict | None:
    """The package's row in the plan's table, or None when the PDF or its table cannot be read or the package is not in it."""
    rows = table(doc_id, pdf_url)
    if rows is None:
        return None
    return next(iter(find(rows, activity_ref)), None)


def clear() -> None:
    with _lock:
        _cache.clear()
