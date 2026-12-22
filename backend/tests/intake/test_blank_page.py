"""A PDF with a completely blank page (no content stream, as Word and scanners make them) is read; the other pages are not lost."""
import io
from pathlib import Path

from pypdf import PdfReader, PdfWriter

from procintel.intake import extract

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "icr_financing_page.pdf"


def test_a_blank_page_does_not_stop_the_file_from_being_read(tmp_path):
    writer = PdfWriter()
    page = PdfReader(str(FIXTURE)).pages[0]
    writer.add_page(page)
    writer.add_blank_page(width=200, height=200)
    writer.add_page(page)
    out = io.BytesIO()
    writer.write(out)
    f = tmp_path / "blank.pdf"
    f.write_bytes(out.getvalue())
    pages = extract.READERS["pdf"](f)
    assert len(pages) == 3 and pages[1].strip() == "" and pages[0] == pages[2] and len(pages[0]) > 200
