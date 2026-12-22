"""Getting a bidding document to read (procintel.journey.bidding_reading): a PDF, Word or text file the specialist gives. Nothing is stored and nothing leaves this server."""
from __future__ import annotations

import io

from procintel.journey import bidding_reading
from procintel.plancheck import reader

MAX_BYTES = reader.MAX_BYTES


def _word(content: bytes) -> str:
    """The text with the tables where they stand: the Bid Data Sheet is a table, and it must stay before the bidders' forms."""
    import docx
    from docx.table import Table

    def lines(container):
        for block in container.iter_inner_content():
            if isinstance(block, Table):
                seen = set()
                for row in block.rows:
                    for cell in row.cells:
                        if cell._tc not in seen:   # a merged cell is given once for each column it covers
                            seen.add(cell._tc)
                            yield from lines(cell)
            else:
                yield block.text

    return "\n".join(lines(docx.Document(io.BytesIO(content))))


def pages_of(filename: str, content: bytes) -> list[str]:
    """ValueError for a type that is not read, or a file with no readable text."""
    text = reader.read(filename, content)
    fmt = reader.format_of(filename)
    if fmt == "docx":
        return [_word(content)]
    marked = text.split("[page ") if fmt == "pdf" else []
    return [p.split("]\n", 1)[-1] for p in marked[1:]] if len(marked) > 1 else [text]


def from_file(filename: str, content: bytes) -> dict:
    pages = pages_of(filename, content)
    out = bidding_reading.read_pages(pages)
    if reader.format_of(filename) != "pdf":   # a Word or text file has no pages to point to
        for item in [*out["words"], *out["blanks"]]:
            item.pop("page", None)
    return out | {"isBiddingDocument": bidding_reading.is_bidding_document(pages), "source": {"kind": "file", "title": filename}}
