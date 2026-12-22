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


def test_a_page_layout_mode_cannot_read_does_not_lose_the_file(tmp_path):
    """Text of no width (seen on covers of World Bank guidance) divides by zero in pypdf's layout mode; that page is read plainly and the others are not lost."""
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
    writer = PdfWriter()
    page = PdfReader(str(FIXTURE)).pages[0]
    writer.add_page(page)
    odd = writer.add_blank_page(width=200, height=200)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
    odd[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 0 Tf 10 100 Td (Procurement Guidance) Tj ET")
    odd[NameObject("/Contents")] = writer._add_object(stream)
    out = io.BytesIO()
    writer.write(out)
    f = tmp_path / "odd.pdf"
    f.write_bytes(out.getvalue())
    pages = extract.READERS["pdf"](f)
    assert len(pages) == 2 and len(pages[0]) > 200
