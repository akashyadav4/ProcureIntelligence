import pytest
from fastapi.testclient import TestClient

from datetime import date, datetime

from procintel.journey import brief, findings, ppsd, ppsd_rules

PID = "P181295/SB-HCC-458890-CS-CDS"


def seed(decide=True, with_ppsd=True, rating=True):
    if with_ppsd:
        body = {"form": "short", "documentDate": "2026-09-01", "contracts": [{"title": "c", "category": "works", "estimatedCostUsd": 60_000_000, "sourceText": "row"}]}
        if rating:
            body["overallRiskRating"] = {"value": "substantial", "sourceText": "rated substantial"}
        ppsd.save("P181295", body, "ana")
        ppsd_rules.run_ppsd_checks("P181295", date(2026, 12, 21))
    items = [findings.make("R-03", "flag", "OPRC level: submit to the CPO.", subject="c1") if rating else findings.make("R-03", "not_checkable", "No risk rating.", subject="c1"),
             findings.make("R-27", "pass", "Current.", subject="project")]
    saved = findings.replace("package", PID, 3, items)
    if decide:
        for f in saved:
            if f["result"] != "pass":
                findings.decide(f["id"], "accept", "", "ana")
    return saved


def test_blockers_list_no_ppsd_open_findings_and_a_missing_rating(journey_db):
    seed(decide=False, with_ppsd=False)
    b = brief.blockers(PID)
    assert any("PPSD" in x for x in b) and any("undecided" in x for x in b)
    seed(decide=True, rating=False)
    assert any("risk rating" in x for x in brief.blockers(PID))


def test_sign_409_lists_blockers_when_a_finding_is_open(journey_db):
    seed(decide=False)
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert c.post(f"/v1/journey/packages/{PID}/brief").status_code == 200
    r = c.post(f"/v1/journey/packages/{PID}/brief/sign", json={"version": 1, "name": "Ana Lopez"})
    assert r.status_code == 409 and any("undecided" in b for b in r.json()["blockers"])


def test_sign_locks_the_version_and_a_second_sign_is_409(journey_db):
    seed()
    d = brief.draft(PID, "ana")
    signed = brief.sign(PID, d["version"], "ana")
    assert signed["status"] == "signed" and signed["signedBy"] == "ana" and len(signed["contentHash"]) == 64
    with pytest.raises(brief.AlreadySigned):
        brief.sign(PID, d["version"], "ana")


def test_editing_after_signing_creates_version_2_and_leaves_version_1_hash_unchanged(journey_db):
    saved = seed()
    d = brief.draft(PID, "ana")
    v1 = brief.sign(PID, d["version"], "ana")
    findings.decide(saved[0]["id"], "reject", "not relevant", "ana")
    d2 = brief.draft(PID, "ana")
    assert d2["version"] == 2 and d2["status"] == "draft"
    still = brief.get(PID, 1)
    assert still["contentHash"] == v1["contentHash"] and still["status"] == "signed" and still["lines"] == v1["lines"]
    assert brief.get(PID)["version"] == 2


def test_a_draft_that_no_longer_matches_the_findings_cannot_be_signed(journey_db):
    saved = seed()
    d = brief.draft(PID, "ana")
    findings.decide(saved[0]["id"], "reject", "changed my mind", "ana")
    with pytest.raises(brief.Blocked) as e:
        brief.sign(PID, d["version"], "ana")
    assert any("out of date" in b for b in e.value.blockers)


def test_every_brief_line_has_a_source(journey_db):
    seed()
    d = brief.draft(PID, "ana")
    assert d["lines"] and all(l["source"] and (l["source"].get("document") or l["source"].get("recordId")) for l in d["lines"])
    assert d["dataCutOff"]["rulePackVersion"] and d["sourceCoverage"]["ppsdVersion"] == 1 and "6" in d["sourceCoverage"]["notChecked"]


def test_narrative_sentence_without_source_is_dropped(journey_db):
    seed()
    d = brief.draft(PID, "ana", narrative=[{"text": "Good sentence.", "source": {"document": "ICR", "edition": "2024", "paragraph": "p3"}},
                                           {"text": "Unsupported claim.", "source": {}}, {"text": "No source key."}])
    assert [n["text"] for n in d["narrative"]] == ["Good sentence."]


def test_a_rejected_finding_is_left_out_and_an_edit_carries_the_reason(journey_db):
    saved = seed(decide=False)
    findings.decide(saved[0]["id"], "edit", "Threshold met, CPO submission is planned for March", "ana")
    d = brief.draft(PID, "ana")
    assert "CPO submission is planned for March" in d["lines"][0]["text"] and d["lines"][0]["decision"] == "edit"
    findings.decide(saved[0]["id"], "reject", "not relevant", "ana")
    assert not any(l["ruleId"] == "R-03" for l in brief.draft(PID, "ana")["lines"])


def test_signature_label_says_record_of_confirmation_not_an_approval(journey_db):
    seed()
    d = brief.draft(PID, "ana")
    signed = brief.sign(PID, d["version"], "ana")
    assert "Record of confirmation, not an approval" in signed["signatureLabel"] and signed["signedBy"] in signed["signatureLabel"]
    assert "approved" not in signed["signatureLabel"].lower().replace("not an approval", "")


def test_export_returns_docx_bytes_starting_PK(journey_db):
    seed()
    brief.draft(PID, "ana")
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    r = c.get(f"/v1/journey/packages/{PID}/brief/export")
    assert r.status_code == 200 and r.content[:2] == b"PK" and "wordprocessingml" in r.headers["content-type"]
    assert c.get("/v1/journey/packages/P1/NOBRIEF/brief/export").status_code == 404


def test_a_draft_and_a_read_list_their_blockers_and_a_signed_one_lists_none(journey_db):
    seed(decide=False)
    d = brief.draft(PID, "ana")
    assert any("undecided" in b for b in d["blockers"]) and brief.get(PID)["blockers"] == d["blockers"]
    findings.replace("package", PID, 3, [findings.make("R-27", "pass", "ok", subject="x")])
    ok = brief.draft(PID, "ana")
    assert ok["blockers"] == []
    assert brief.sign(PID, ok["version"], "ana")["blockers"] == []


def test_the_signature_is_dated_where_the_specialist_is(journey_db, monkeypatch):
    seed()
    monkeypatch.setattr(brief, "_now", lambda: datetime(2026, 12, 23, 3, 30))
    d = brief.draft(PID, "ana")
    signed = brief.sign(PID, d["version"], "ana", time_zone="America/New_York")
    assert signed["signatureLabel"].startswith("Signed by ana on 2026-12-22 (America/New_York). ")
    assert brief.get(PID)["signatureLabel"] == signed["signatureLabel"]


@pytest.mark.parametrize("zone", [None, "", "Nowhere/Else", "../etc/passwd"])
def test_without_a_known_time_zone_the_signature_date_says_it_is_utc(journey_db, monkeypatch, zone):
    seed()
    monkeypatch.setattr(brief, "_now", lambda: datetime(2026, 12, 23, 3, 30))
    d = brief.draft(PID, "ana")
    assert brief.sign(PID, d["version"], "ana", time_zone=zone)["signatureLabel"].startswith("Signed by ana on 2026-12-23 (UTC). ")


def test_the_sign_endpoint_takes_the_time_zone(journey_db, monkeypatch):
    seed()
    monkeypatch.setattr(brief, "_now", lambda: datetime(2026, 12, 23, 3, 30))
    d = brief.draft(PID, "ana")
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    got = c.post(f"/v1/journey/packages/{PID}/brief/sign", json={"version": d["version"], "name": "Ana", "timeZone": "America/New_York"}).json()
    assert "on 2026-12-22 (America/New_York)" in got["signatureLabel"]
