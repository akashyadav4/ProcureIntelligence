"""The run's PDF as pages: how many, how big, and a picture of each.

Sizes are in PDF points (1/72 inch) with the origin at the top-left, the same frame pdfplumber gives table and figure
boxes in, so the Debugging tab can draw those boxes over a page picture by scaling one onto the other.
"""
from __future__ import annotations

from pathlib import Path

RENDER_SCALE = 1.5   # picture pixels per PDF point: sharp enough to read body text, small enough to send quickly


def page_sizes(pdf: Path) -> list[dict[str, float]]:
    """[{"width", "height"}] in points, one per page."""
    import pypdfium2 as pdfium
    doc = pdfium.PdfDocument(str(pdf))
    try:
        return [{"width": round(w, 1), "height": round(h, 1)} for w, h in (doc[i].get_size() for i in range(len(doc)))]
    finally:
        doc.close()


def render_page(pdf: Path, page: int, out: Path) -> Path:
    """A PNG of page `page` (1-based), written to `out` once and reused afterwards."""
    if out.exists():
        return out
    import pypdfium2 as pdfium
    doc = pdfium.PdfDocument(str(pdf))
    try:
        if not 1 <= page <= len(doc):
            raise ValueError(f"page {page} is not in a {len(doc)}-page document")
        image = doc[page - 1].render(scale=RENDER_SCALE).to_pil()
        out.parent.mkdir(parents=True, exist_ok=True)
        image.save(out, format="PNG")
        return out
    finally:
        doc.close()
