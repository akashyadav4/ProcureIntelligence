"""What the readers of steps 4 and 5 share: the text of an uploaded file page by page, and the dates written in it."""
from __future__ import annotations

import io
import re
from datetime import date

from procintel.plancheck import reader

MONTHS = {m: i for i, names in enumerate(("january jan", "february feb", "march mar", "april apr", "may", "june jun", "july jul", "august aug", "september sept sep", "october oct",
                                          "november nov", "december dec"), 1) for m in names.split()}
_MONTH = "(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")\b\.?"
_DATES = (re.compile(rf"\b(?P<d>\d{{1,2}})\s*(?:st|nd|rd|th)?\s*(?:of\s+)?(?P<m>{_MONTH})\s*,?\s*(?P<y>20\d{{2}})", re.IGNORECASE),
          re.compile(rf"\b(?P<m>{_MONTH})\s*(?P<d>\d{{1,2}})\s*(?:st|nd|rd|th)?\s*,?\s*(?P<y>20\d{{2}})", re.IGNORECASE),
          re.compile(r"\b(?P<y>20\d{2})-(?P<m>\d{2})-(?P<d>\d{2})\b"),
          re.compile(r"\b(?P<d>\d{1,2})[/.-](?P<m>\d{1,2})[/.-](?P<y>20\d{2})\b"))


class Text:
    """The document on one line, with the page each character is on."""

    def __init__(self, pages: list[str]):
        self.starts, parts, at = [], [], 0
        for page in pages:
            self.starts.append(at)
            line = re.sub(r"\s+", " ", page).strip() + " "
            parts.append(line)
            at += len(line)
        self.text = "".join(parts)

    def page(self, at: int) -> int:
        return sum(1 for s in self.starts if s <= at)


def date_in(text: str) -> tuple[str | None, int, int] | None:
    """(the first date written in the text, where it starts, where it ends). The date is None when it does not exist (31 February) or can be read two ways:
    05/06/2024 can be 5 June or May 6; 26/03/2024 can only be 26 March."""
    found = []
    for rx in _DATES:
        if (m := rx.search(text)):
            month = m["m"].lower().rstrip(".")
            number = MONTHS.get(month) or int(month)
            two_ways = rx is _DATES[3] and int(m["d"]) <= 12 and int(m["d"]) != number
            try:
                value = None if two_ways else date(int(m["y"]), number, int(m["d"])).isoformat()
            except ValueError:
                value = None
            found.append((m.start(), -m.end(), value))
    if not found:
        return None
    start, end, value = min(found, key=lambda f: f[:2])
    return value, start, -end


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
