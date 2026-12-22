"""Getting a bidding document to read (procintel.journey.bidding_reading): a PDF, Word or text file the specialist gives. Nothing is stored and nothing leaves this server."""
from __future__ import annotations

from procintel.journey import bidding_reading, clauses
from procintel.journey.document_text import pages_of
from procintel.plancheck import reader

MAX_BYTES = reader.MAX_BYTES


def from_file(filename: str, content: bytes) -> dict:
    pages = pages_of(filename, content)
    out = bidding_reading.read_pages(pages) | {"clauses": clauses.compare(pages)}
    if reader.format_of(filename) != "pdf":   # a Word or text file has no pages to point to
        for item in [*out["words"], *out["blanks"], *out["clauses"]["differences"]]:
            item.pop("page", None)
    return out | {"isBiddingDocument": bidding_reading.is_bidding_document(pages), "source": {"kind": "file", "title": filename}}
