"""A document chosen for one package may belong to another: the specialist is told before they save what was read from it."""
import pytest
from fastapi.testclient import TestClient

from procintel.journey import document_match

SERBIA = {"package_id": "P164824/SER-EDGE-RFB-G-24-45", "project_name": "Enabling Digital Governance Project", "country": "Republic of Serbia"}


def check(text, reference=None, **over):
    return document_match.check([text], reference=reference, **{**SERBIA, **over})


def test_another_projects_document_is_said():
    out = check("Tajikistan Rural Economy Development Project (P168326). Procurement strategy.", package_id="P164824")
    assert len(out) == 2 and "P168326" in out[0] and "does not name" in out[1]


def test_a_document_that_names_the_country_project_or_reference_passes():
    assert check("Ministry of Trade, Serbia. Bidding document.") == []
    assert check("ENABLING DIGITAL\nGOVERNANCE  PROJECT") == []
    assert check("Activity Reference No.: SER-EDGE-RFB-G-24-45", "SER-EDGE-RFB-G-24-45") == []


def test_another_reference_is_said_even_in_the_right_country():
    out = check("Republic of Serbia. Reference CTD/REDP/SH/W-01", "CTD/REDP/SH/W-01")
    assert out == ["It gives the reference CTD/REDP/SH/W-01; this package's is SER-EDGE-RFB-G-24-45. Check it is the right document."]


def test_nothing_is_claimed_when_neither_project_name_nor_country_is_known():
    assert check("Some text.", project_name=None, country=None) == []


def test_country_names_are_matched_by_their_short_form():
    assert document_match.check(["Government of Tanzania"], package_id="P1", project_name=None, country="United Republic of Tanzania") == []


@pytest.mark.parametrize("path", [
    "packages/P164824/SER-EDGE-RFB-G-24-45/bidding-reading",
    "packages/P164824/SER-EDGE-RFB-G-24-45/evaluation-reading",
    "projects/P164824/ppsd-reading",
])
def test_reading_another_projects_file_comes_with_warnings(journey_db, monkeypatch, path):
    from procintel.api.routes import journey as routes
    monkeypatch.setattr(routes, "_identity", lambda _: ("Enabling Digital Governance Project", "Republic of Serbia"))
    client = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    file = {"file": ("other.txt", b"Rural Economy Development Project (P168326), Tajikistan. Bidding document.", "text/plain")}
    warnings = client.post(f"/v1/journey/{path}", files=file).json()["warnings"]
    assert any("P168326" in w for w in warnings) and any("Serbia" in w for w in warnings)
