"""Getting a PPSD to read (procintel.journey.ppsd_reading): a PDF, Word or text file the specialist gives, or the project's published documents. The World Bank has no
document type for PPSDs; the published ones are inside "Procurement Plan" files. Nothing is stored and nothing leaves this server.
"""
from __future__ import annotations

import io

from procintel.journey import ppsd_reading
from procintel.packages.plan_source import PlanUnavailable, latest_plan
from procintel.packages.plan_table import _fetch as fetch
from procintel.plancheck import reader

MAX_BYTES = reader.MAX_BYTES
MAX_PAGES = 200


def _pdf_tables(content: bytes) -> list[tuple[int, list[list]]]:
    import pdfplumber
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        return [(n, table) for n, page in enumerate(pdf.pages[:MAX_PAGES], 1) for table in page.extract_tables()]


def _word_tables(content: bytes) -> list[tuple[int, list[list]]]:
    """Every table; python-docx repeats a merged cell's text in each column it covers, so only its first column keeps it."""
    import docx
    out = []
    for table in docx.Document(io.BytesIO(content)).tables:
        rows = []
        for row in table.rows:
            seen, cells = set(), []
            for cell in row.cells:
                cells.append(None if cell._tc in seen else cell.text)
                seen.add(cell._tc)
            rows.append(cells)
        out.append((1, rows))
    return out


def load(filename: str, content: bytes) -> tuple[list[str], list[tuple[int, list[list]]]]:
    """(the text of each page, the tables with their page). ValueError for a type that is not read, or a file with no readable text."""
    fmt = reader.format_of(filename)
    text = reader.read(filename, content)
    if fmt == "pdf":
        marked = text.split("[page ")
        pages = [p.split("]\n", 1)[-1] for p in marked[1:]] if len(marked) > 1 else [text]
        try:
            return pages, _pdf_tables(content)
        except Exception:   # noqa: BLE001 - the text was readable; without tables the contracts are added by hand
            return pages, []
    return [text], _word_tables(content) if fmt == "docx" else []


def _reading(pages, tables, source: dict, paged: bool) -> dict:
    out = ppsd_reading.read_pages(pages, tables)
    if not paged:   # a Word or text file has no pages to point to
        for item in [*out["record"].get("contracts", []), *(p for ps in out["passages"].values() for p in ps), *filter(None, [out["record"].get("overallRiskRating")])]:
            item.pop("page", None)
    return out | {"isPpsd": ppsd_reading.is_ppsd(pages), "source": source}


def from_file(filename: str, content: bytes) -> dict:
    pages, tables = load(filename, content)
    return _reading(pages, tables, {"kind": "file", "title": filename, "date": None, "url": None}, reader.format_of(filename) == "pdf")


def published(project_id: str) -> dict:
    """The PPSD inside the project's latest published procurement plan. LookupError when there is none or the file cannot be read."""
    try:
        plan = latest_plan(project_id)
    except PlanUnavailable as e:
        raise LookupError(str(e)) from e
    if not ppsd_reading.is_ppsd(plan.text.split("\f")):
        raise LookupError("the project's latest published procurement plan does not contain a PPSD")
    try:
        pages, tables = load("plan.pdf", fetch(plan.url))
    except Exception as e:   # noqa: BLE001 - the download or the PDF failed
        raise LookupError("the published file with the PPSD could not be read") from e
    return _reading(pages, tables, {"kind": "published", "title": plan.title, "date": plan.date, "url": plan.url}, True)
