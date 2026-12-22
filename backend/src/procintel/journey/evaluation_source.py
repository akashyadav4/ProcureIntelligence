"""Getting an evaluation report to read (procintel.journey.evaluation_reading). The report is confidential until the award is notified: it is read in memory, never stored, and
nothing leaves this server."""
from __future__ import annotations

from procintel.journey import evaluation_reading
from procintel.journey.document_text import pages_of
from procintel.plancheck import reader

MAX_BYTES = reader.MAX_BYTES


def from_file(filename: str, content: bytes) -> dict:
    pages = pages_of(filename, content)
    out = evaluation_reading.read_pages(pages)
    if reader.format_of(filename) != "pdf":   # a Word or text file has no pages to point to
        for item in out["words"]:
            item.pop("page", None)
    return out | {"isEvaluationReport": evaluation_reading.is_evaluation_report(pages), "source": {"kind": "file", "title": filename}}
