"""Messages a specialist can act on, a signed brief that says when the records moved on, and lessons that are lessons."""
import io

import pytest
from docx import Document

from procintel.journey import brief, evidence, findings, ppsd, ppsd_rules
from procintel.plancheck import reader
from procintel.reports import word

from test_brief import PID, seed


def test_a_damaged_file_is_said_in_words():
    with pytest.raises(ValueError) as e:
        reader.read("notes.pdf", b"just some text, not a document")
    assert str(e.value) == "the file may be damaged, password-protected or not really a PDF file"


@pytest.mark.parametrize("record, contract, words", [
    ({}, {"envelopes": "two"}, "The record does not say whether Rated Criteria are described."),
    ({"ratedCriteriaDescribed": {"value": True}}, {}, "The record does not say how many envelopes are used."),
    ({}, {}, "The record does not say whether Rated Criteria are described and how many envelopes are used."),
])
def test_r11_names_only_what_is_missing(journey_db, record, contract, words):
    c = {"id": "c1", "title": "Cloud", "category": "goods", "competition": "international", "estimatedCostUsd": 2e6, "bankOversight": "prior", "sourceText": "row", **contract}
    c.pop("id")
    ppsd.save("P181295", {"form": "short", "contracts": [c], **{k: {**v, "sourceText": "words"} for k, v in record.items()}}, "ana")
    out = ppsd_rules.run_ppsd_checks("P181295")
    assert next(f for f in out if f["ruleId"] == "R-11")["message"] == words


NOTICE = "The records have changed since this version was signed. Make a new version to include what has changed."


def signed(journey_db):
    seed()
    d = brief.draft(PID, "ana")
    return brief.sign(PID, d["version"], "ana")


def test_a_signed_brief_says_when_the_records_have_changed(journey_db):
    assert signed(journey_db)["changedSince"] is None
    saved = findings.for_scope("package", PID, 3)
    keep = [findings.make(f["ruleId"], f["result"], f["message"], subject=f["subject"]) for f in saved]
    findings.replace("package", PID, 3, keep)   # the same checks run again change nothing
    assert brief.get(PID)["changedSince"] is None
    findings.replace("package", PID, 3, keep + [findings.make("R-28", "flag", "Planned award is before planned notice.", subject="x")])
    now = brief.get(PID)
    assert now["changedSince"] == NOTICE and now["status"] == "signed"
    text = "\n".join(p.text for p in Document(io.BytesIO(word.brief_docx(now))).paragraphs)
    assert NOTICE in text


def lesson(section, text="Bids were late."):
    return {"text": text, "citation": {"section": section, "projectId": "P1"}}


def test_only_passages_about_problems_and_lessons_are_kept_lessons_first():
    given = [lesson(s) for s in ("A. Context At Appraisal ¶8", "B. Key Outputs", "I. Project Status And Rationale For Restructuring ¶5", "Ii. Description Of Proposed Changes ¶25",
                                 "Annex 5. Borrower, Co-Financier And Other Partner/Stakeholder Comments", "Tourism", "V. Lessons And Recommendations ¶96",
                                 "B. Key Factors During Implementation ¶56")]
    assert [l["citation"]["section"] for l in evidence.useful(given)] == ["V. Lessons And Recommendations ¶96", "B. Key Factors During Implementation ¶56",
                                                                          "I. Project Status And Rationale For Restructuring ¶5"]
    assert evidence.useful(None) is None
    assert evidence.useful([{"text": "No section is named.", "citation": None}])


def test_implementation_status_updates_are_not_lessons():
    given = [lesson(s) for s in ("Key Issues & Status: Implementation Status And Key Decisions ¶4.1", "Implementation Status And Key Decisions",
                                 "Overall Assessment Of Key Issues", "B. Key Factors During Implementation ¶56")]
    assert [l["citation"]["section"] for l in evidence.useful(given)] == ["Overall Assessment Of Key Issues", "B. Key Factors During Implementation ¶56"]
