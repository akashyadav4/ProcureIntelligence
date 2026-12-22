"""An uploaded plan to text. Any format procintel.intake.extract can read, plus csv; a PDF keeps its page numbers so a result can say
where in the plan its evidence is. Adding a format = one reader in READERS (xlsx needs a spreadsheet library we do not ship yet)."""
from __future__ import annotations

import tempfile
from pathlib import Path

from procintel.intake import extract

READERS = {**extract.READERS, "csv": extract._text}
MAX_BYTES = extract.MAX_BYTES


def format_of(filename: str) -> str | None:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    return ext if ext in READERS else None


def accepted() -> list[str]:
    return sorted(READERS)


def read(filename: str, content: bytes) -> str:
    """The plan's text. ValueError for an unsupported type, an empty file or one with no readable text."""
    fmt = format_of(filename)
    if fmt is None:
        raise ValueError(f"unsupported file type; accepted: {', '.join(accepted())}")
    if not content:
        raise ValueError("the file is empty")
    if len(content) > MAX_BYTES:
        raise ValueError(f"the file is larger than {MAX_BYTES // 2**20} MB")
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / f"plan.{fmt}"
        path.write_bytes(content)
        try:
            pages = READERS[fmt](path)
        except Exception as e:                      # a damaged or encrypted file: say so, do not crash
            raise ValueError(f"the file may be damaged, password-protected or not really a {fmt.upper()} file") from e
    text = "\n".join(f"[page {i}]\n{p}" for i, p in enumerate(pages, 1)) if fmt == "pdf" and len(pages) > 1 else "\n".join(pages)
    if len(text.strip()) < 20:
        raise ValueError("no readable text in the file (a scan needs OCR, which is not applied to plans)")
    return text
