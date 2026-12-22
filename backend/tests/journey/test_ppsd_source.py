"""Where a PPSD is read from: a file the specialist uploads, or the project's published documents (PPSDs are published inside "Procurement Plan" files)."""
import io

import docx
import pytest
from fastapi.testclient import TestClient

from procintel.journey import ppsd_source
from procintel.packages.plan_source import Plan, PlanUnavailable

TITLE = "Project Procurement Strategy for Development (PPSD)"


def word_file():
    d = docx.Document()
    d.add_paragraph(TITLE)
    d.add_paragraph("Short-Form")
    d.add_paragraph("Overall Procurement Risk Rating: Substantial")
    t = d.add_table(rows=1, cols=5)
    for c, h in zip(t.rows[0].cells, ("Contract Title", "Estimated Cost US$", "Bank Oversight", "Procurement Approach", "Selection Methods")):
        c.text = h
    section = t.add_row().cells
    section[0].merge(section[4]).text = "GOODS"
    for c, v in zip(t.add_row().cells, ("Laptops", "120,000", "Post", "National", "RFQ")):
        c.text = v
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


def client():
    from procintel.api.app import app
    return TestClient(app)


def test_a_word_file_with_merged_section_rows():
    got = ppsd_source.from_file("PPSD draft.docx", word_file())
    assert got["record"]["form"] == "short" and got["record"]["overallRiskRating"]["value"] == "substantial"
    c = got["record"]["contracts"][0]
    assert (c["title"], c["category"], c["estimatedCostUsd"], c["selectionMethod"]) == ("Laptops", "goods", 120000.0, "RFQ")
    assert "page" not in c and got["source"] == {"kind": "file", "title": "PPSD draft.docx", "date": None, "url": None} and got["isPpsd"] is True


def test_a_real_ppsd_pdf():
    from pathlib import Path
    f = Path(__file__).resolve().parents[3] / "docs" / "ppsd-sources" / "sample-P181237-b.pdf"
    if not f.exists():
        pytest.skip("the sample PPSD is not in this checkout")
    got = ppsd_source.from_file(f.name, f.read_bytes())
    assert got["record"]["overallRiskRating"]["value"] == "substantial" and got["record"]["overallRiskRating"]["page"] > 1
    assert len(got["record"]["contracts"]) == 17 and sum(c["estimatedCostUsd"] for c in got["record"]["contracts"]) == 5236070.0


def test_a_file_that_is_not_a_ppsd_is_read_but_said_so():
    assert ppsd_source.from_file("notes.txt", b"Meeting notes about the new office and the lunch menu.")["isPpsd"] is False


def test_the_published_plan_that_holds_the_ppsd(monkeypatch):
    text = f"Public Disclosure Authorized\n{TITLE}\n\fMarket Analysis\nProcurement Risk Analysis"
    monkeypatch.setattr(ppsd_source, "latest_plan", lambda _: Plan("401", "Micronesia - Procurement Plan", "2026-11-02", "https://documents.worldbank.org/x.pdf", text, "txt"))
    monkeypatch.setattr(ppsd_source, "fetch", lambda url: b"%PDF")
    monkeypatch.setattr(ppsd_source, "load", lambda name, content: ([TITLE, "Overall Procurement Risk Rating: High"], []))
    got = ppsd_source.published("P181237")
    assert got["record"]["overallRiskRating"]["value"] == "high" and got["source"]["kind"] == "published" and got["source"]["url"].endswith("x.pdf")


def test_no_published_ppsd(monkeypatch):
    monkeypatch.setattr(ppsd_source, "latest_plan", lambda _: Plan("1", "Plan", "2026-01-01", "https://documents.worldbank.org/x.pdf", "Procurement Plan. Activity Reference No.", "txt"))
    with pytest.raises(LookupError, match="does not contain a PPSD"):
        ppsd_source.published("P1")

    def none(_):
        raise PlanUnavailable("no plan")
    monkeypatch.setattr(ppsd_source, "latest_plan", none)
    with pytest.raises(LookupError):
        ppsd_source.published("P1")


def test_the_endpoints(journey_db, monkeypatch):
    c, url = client(), "/v1/journey/projects/P181237/ppsd-reading"
    got = c.post(url, files={"file": ("PPSD draft.docx", word_file())})
    assert got.status_code == 200 and got.json()["record"]["contracts"][0]["title"] == "Laptops"
    assert c.get("/v1/journey/projects/P181237/ppsd").status_code == 404      # reading saves nothing
    assert c.post(url, files={"file": ("x.exe", b"MZ")}).status_code == 400
    assert c.post(url, files={"file": ("x.pdf", b"not a pdf")}).status_code == 400
    monkeypatch.setattr(ppsd_source, "MAX_BYTES", 10)
    assert c.post(url, files={"file": ("a.txt", b"x" * 11)}).status_code == 413

    def absent(_):
        raise LookupError("the project's latest published procurement plan does not contain a PPSD")
    monkeypatch.setattr(ppsd_source, "published", absent)
    gone = c.get(url)
    assert gone.status_code == 404 and "does not contain a PPSD" in gone.json()["error"]
