"""Step 7, the brief's narrative: sentences written from the package's own records, each checked against the records it cites."""
import json

import pytest
from docx import Document
from fastapi.testclient import TestClient

from procintel.core import llm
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
    return [f["text"] for f in facts(**over) if f["tell"]]


def model(monkeypatch, sentences):
    """A model that answers with these sentences; what it was sent is kept in the returned list."""
    sent = []
    monkeypatch.setattr(llm, "available", lambda *a: True)
    monkeypatch.setattr(llm, "model_name", lambda *a: "test-model")
    monkeypatch.setattr(llm, "complete", lambda system, user, **k: sent.append((system, user)) or (sentences if isinstance(sentences, str) else json.dumps({"sentences": sentences})))
    return sent


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    monkeypatch.setattr(llm, "available", lambda *a: False)
    monkeypatch.setattr("procintel.core.decide.available", lambda: False)


def number_of(items, words):
    return next(i for i, f in enumerate(items, 1) if words in f["text"])


def test_the_records_say_what_is_bought_what_was_checked_and_how_similar_ones_ran(journey_db):
    seed()
    text = " ".join(told())
    assert "Curriculum design" in text and "Skills Project" in text
    assert "Step 3, Clear the Procurement Plan: 2 checks ran; 1 passed and 1 needs a look." in text
    assert "3 of 4 comparable packages have a timed tender-to-award period: a median of 100 days, from 90 to 140." in text
    assert "Four bids instead of two" in text and "P222222/W-1" in text
    assert all(f["source"].get("recordId") or f["source"].get("paragraph") for f in facts())


def test_a_rejected_finding_is_counted_as_set_aside_and_not_given_to_the_writer(journey_db):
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


def test_without_a_model_the_records_themselves_are_the_narrative(journey_db):
    seed()
    out = narrative.write(facts())
    assert [s["text"] for s in out["sentences"]] == told() and out["model"] is None and "no language model" in out["note"].lower()


REPORT = "The report gives 5 bids received, but the World Bank award notice lists 3."
GOOD = "The report gives 5 bids, but the award notice lists 3."


def flagged(*texts):
    return [{"text": t, "source": {"recordId": str(i)}, "tell": False} for i, t in enumerate(texts)]


def test_the_model_writes_only_about_the_findings_and_prism_states_figures_quotes_and_past_cases_itself(journey_db, monkeypatch):
    seed()
    items = facts()
    assert [f["text"] for f in items if not f["tell"]] == ["OPRC level: submit to the CPO."]
    sent = model(monkeypatch, [{"text": "At OPRC level, submit to the CPO.", "citations": [1]}])
    out = narrative.write(items)
    texts = [s["text"] for s in out["sentences"]]
    assert [t for t in texts if t != "At OPRC level, submit to the CPO."] == told() and texts.index("At OPRC level, submit to the CPO.") == next(i for i, f in enumerate(items) if not f["tell"])
    assert [s["text"] for s in out["sentences"] if s.get("written")] == ["At OPRC level, submit to the CPO."] and out["model"] == "test-model" and "test-model" in out["note"]
    assert "OPRC level" in sent[0][1] and not any(x in sent[0][1] for x in ("checks ran", "past report", "similar package"))


def test_only_findings_that_need_attention_are_given_to_the_model(journey_db):
    saved = seed()
    findings.replace("package", PID, 3, [findings.make("R-03", "not_checkable", "No date is given.", subject="c1"), findings.make("R-22", "flag", "The plan says RFQ; the PPSD says RFB.", subject="c1")])
    for f in findings.for_scope("package", PID, 3):
        findings.decide(f["id"], "accept", "", "ana")
    assert [f["text"] for f in facts() if not f["tell"]] == ["The plan says RFQ; the PPSD says RFB."] and saved


def test_with_nothing_for_it_to_write_about_the_model_is_not_called(journey_db, monkeypatch):
    sent = model(monkeypatch, [])
    out = narrative.write(facts())
    assert sent == [] and out["model"] is None and out["sentences"] and "gave nothing" not in out["note"]


@pytest.mark.parametrize("text", [
    "The report gives 6 bids, but the award notice lists 3.",                        # a number the record does not hold
    "The report does not give 5 bids, but the award notice lists 3.",                # turned round
    "The report gives 5 bids, but the award notice lists 3 and is approved.",        # a verdict PRISM never gives
    "The report gives 5 bids, but the award notice lists 3 and the bidding document lists 3.",   # a second claim from one number, seen with a small model
    "The World Bank explains the outcome by weather and politics.",                  # not in the record
])
def test_a_sentence_its_record_does_not_support_is_dropped_and_counted(monkeypatch, text):
    model(monkeypatch, [{"text": GOOD, "citations": [1]}, {"text": text, "citations": [1]}, {"text": GOOD, "citations": []}, {"text": GOOD, "citations": [99]}])
    out = narrative.write(flagged(REPORT))
    assert [s["text"] for s in out["sentences"]] == [GOOD] and "3 more sentences were left out" in out["note"]


def test_an_unsupported_remark_behind_a_supported_sentence_is_cut_off(monkeypatch):
    """Seen with a small model: every finding followed by a remark of its own."""
    model(monkeypatch, [{"text": GOOD + " This is a discrepancy in the procurement process.", "citations": [1]}])
    assert [s["text"] for s in narrative.write(flagged(REPORT))["sentences"]] == [GOOD]


def test_a_lost_not_is_dropped(monkeypatch):
    model(monkeypatch, [{"text": "The contract shall be awarded during the standstill period.", "citations": [1]}])
    out = narrative.write(flagged("The contract shall not be awarded during the standstill period."))
    assert out["sentences"] == [] and out["model"] is None


def test_a_model_that_goes_on_is_cut_at_six_sentences(monkeypatch):
    texts = [f"The plan row {w} has a missing date." for w in "alpha bravo charlie delta echo foxtrot golf hotel".split()]
    model(monkeypatch, [{"text": t, "citations": [i]} for i, t in enumerate(texts, 1)])
    assert [s["text"] for s in narrative.write(flagged(*texts))["sentences"]] == texts[:6]


@pytest.mark.parametrize("reply", ["not json at all", '{"sentences": []}'])
def test_an_unusable_reply_falls_back_to_the_records(journey_db, monkeypatch, reply):
    seed()
    model(monkeypatch, reply)
    out = narrative.write(facts())
    assert [s["text"] for s in out["sentences"]] == told() and out["model"] is None


def test_a_model_that_fails_falls_back_to_the_records(journey_db, monkeypatch):
    seed()
    model(monkeypatch, [])
    monkeypatch.setattr(llm, "complete", lambda *a, **k: (_ for _ in ()).throw(TimeoutError()))
    assert [s["text"] for s in narrative.write(facts())["sentences"]] == told()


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


def test_a_cited_record_that_adds_nothing_to_the_sentence_is_not_named_as_its_source(monkeypatch):
    """Seen with a small model: every sentence also cited the first record."""
    items = [{"text": t, "source": {"recordId": str(i)}, "tell": False} for i, t in enumerate([
        "The PPSD does not justify the selection method; the plan's methods must be justified in it.",
        "Fewer than two planned dates are given, so their order cannot be checked.",
        "The plan row does not state its review type."])]
    model(monkeypatch, [{"text": "Fewer than two planned dates are given, so their order cannot be checked.", "citations": [1, 2]},
                        {"text": "The plan's methods must be justified in the PPSD, and the plan row does not state its review type.", "citations": [1, 2, 3]}])
    assert [[x["recordId"] for x in s["sources"]] for s in narrative.write(items)["sentences"]] == [["1"], ["0", "2"]]
