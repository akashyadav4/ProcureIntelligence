"""Step 7, the brief's narrative: the package's own records stated as they are, each with its source. No language model writes any of it."""
import pytest
from docx import Document
from fastapi.testclient import TestClient

from procintel.journey import brief, findings, narrative

from test_brief import PID, seed

COMP = [{"packageId": f"P{i}/X", "projectName": "Roads", "tenderToAwardDays": d} for i, d in enumerate([90, 100, 140, None])]
LESSON = {"text": "Bids were late because the design was incomplete. The contract was then varied twice.", "cited": True,
          "citation": {"id": "c1", "docId": "d1", "title": "Roads completion report", "section": "Lessons ¶4", "url": "https://documents.worldbank.org/x", "projectName": "Roads", "projectId": "P111111"}}
CASE = {"packageId": "P222222/W-1", "description": "Rural roads", "reasons": ["same country"], "timing": {"text": "From tender notice to contract award took 140 days."},
        "milestones": [], "interventions": [{"date": "2025-01-02", "what": "Extended the bidding period", "result": "Four bids instead of two"}]}
PACKAGE = {"description": "Curriculum design", "procGroup": "CS", "methodCode": "CDS", "projectName": "Skills Project"}


def facts(**over):
    return narrative.facts(PID, **{"package": PACKAGE, "comparables": COMP, "lessons": [LESSON], "cases": [CASE], **over})


def told(**over):
    return [f["text"] for f in facts(**over)]


def test_the_records_say_what_is_bought_what_was_checked_and_how_similar_ones_ran(journey_db):
    seed()
    text = " ".join(told())
    assert "Curriculum design" in text and "Skills Project" in text
    assert "Step 3, Clear the Procurement Plan: 2 checks ran; 1 passed and 1 needs a look." in text
    assert "3 of 4 comparable packages have a timed tender-to-award period: a median of 100 days, from 90 to 140." in text
    assert "Four bids instead of two" in text and "P222222/W-1" in text
    assert all(f["source"].get("recordId") or f["source"].get("paragraph") for f in facts())


def test_a_rejected_finding_is_counted_as_set_aside_and_not_stated(journey_db):
    saved = seed(decide=False)
    findings.decide(saved[0]["id"], "reject", "not relevant", "ana")
    items = facts()
    assert any("1 set aside by the specialist" in f["text"] for f in items) and not any("submit to the CPO" in f["text"] for f in items)


def test_a_lesson_is_quoted_with_its_report(journey_db):
    f, = [f for f in facts() if "design was incomplete" in f["text"]]
    assert f["source"] == {"document": "Roads completion report", "edition": "Roads (P111111)", "paragraph": "Lessons ¶4", "url": "https://documents.worldbank.org/x"}
    assert not any("Uncited" in x for x in told(lessons=[{"text": "Uncited thing.", "cited": False, "citation": None}]))


def test_nothing_known_says_nothing(journey_db):
    assert narrative.facts(PID, package=None, comparables=[], lessons=None, cases=[]) == []
    assert narrative.write([])["sentences"] == []


def test_every_finding_that_needs_attention_is_stated_in_full_the_latest_step_first(journey_db):
    """A model asked to sum these up dropped the most serious ones and left sentences hanging."""
    seed()
    long = "1 complaint is open. The Borrower shall not proceed with the contract award until it is addressed (5.91)."
    findings.replace("package", PID, 3, [findings.make("R-22", "flag", "The plan says RFQ; the PPSD says RFB.", subject="c1"), findings.make("R-28", "not_checkable", "No date is given.", subject="c1")])
    findings.replace("package", PID, 6, [findings.make("R-31", "flag", long, subject="award")])
    for step in (3, 6):
        for f in findings.for_scope("package", PID, step):
            findings.decide(f["id"], "accept", "", "ana")
    stated = told()
    assert stated.index(long) < stated.index("The plan says RFQ; the PPSD says RFB.")
    assert "No date is given." not in stated
    out = narrative.write(facts())
    assert [s["text"] for s in out["sentences"]] == stated and "no language model" in out["note"].lower()


@pytest.fixture
def client(journey_db, monkeypatch):
    from procintel.api.routes import journey as routes
    monkeypatch.setattr(routes, "_comparables", lambda _: COMP)
    monkeypatch.setattr(routes, "_lessons", lambda _: [LESSON])
    monkeypatch.setattr(routes, "_package", lambda _: PACKAGE)
    seed()
    return TestClient(__import__("procintel.api.app", fromlist=["app"]).app)


def test_the_brief_gets_a_narrative_only_when_asked_and_a_sentence_can_be_taken_out(client):
    url = f"/v1/journey/packages/{PID}/brief"
    assert client.post(url).json()["narrative"] == []
    full = client.post(url, json={"writeNarrative": True}).json()
    assert len(full["narrative"]) > 2 and full["narrativeNote"] and all(s["sources"] for s in full["narrative"])
    less = client.post(url, json={"keepNarrative": [0, 2]}).json()
    assert less["narrative"] == [full["narrative"][0], full["narrative"][2]] and less["narrativeNote"] == full["narrativeNote"]
    signed = client.post(url + "/sign", json={"version": less["version"], "name": "Ana Lopez"}).json()
    assert signed["status"] == "signed" and signed["narrative"] == less["narrative"]
    assert client.post(url, json={"keepNarrative": [0]}).status_code == 409   # the signed version is locked


def test_a_narrative_written_before_the_checks_changed_cannot_be_signed(client):
    d = client.post(f"/v1/journey/packages/{PID}/brief", json={"writeNarrative": True}).json()
    saved = findings.for_scope("package", PID, 3)
    keep = [findings.make(f["ruleId"], f["result"], f["message"], subject=f["subject"]) for f in saved]
    findings.replace("package", PID, 3, keep + [findings.make("R-28", "pass", "The planned dates are in order.", subject="x")])   # the lines stay the same, the counts do not
    assert d["lines"] == brief._lines(PID)
    with pytest.raises(brief.Blocked) as e:
        brief.sign(PID, d["version"], "ana")
    assert any("narrative" in b for b in e.value.blockers)


def test_the_word_file_holds_the_narrative_its_sources_and_how_it_was_made(client):
    import io
    client.post(f"/v1/journey/packages/{PID}/brief", json={"writeNarrative": True})
    text = "\n".join(p.text for p in Document(io.BytesIO(client.get(f"/v1/journey/packages/{PID}/brief/export").content)).paragraphs)
    assert "Source: Roads completion report, Roads (P111111), Lessons ¶4" in text and "Source: World Bank award records, comparable packages" in text
    assert "no language model" in text.lower()
