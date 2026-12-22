"""Step 4 against the rest of the journey: the bidding document beside the saved plan row and the PPSD contract it carries out."""
from fastapi.testclient import TestClient

from procintel.journey import bidding, plan_rules, ppsd, rulepack

M = 1_000_000
PID = "P181295/KE-ICTA-466783-GO-RFB"
PLAN = {"id": "KE-ICTA-466783-GO-RFB", "method": "Request for Bids", "competition": "international", "plannedDates": {}}
CONTRACT = {"id": "c", "title": "Printers", "category": "goods", "estimatedCostUsd": 12 * M, "envelopes": "two", "ratedCriteriaWeightPercent": 60.0, "selectionMethod": "RFB"}


def check(entry, **kw):
    return {f["rule_id"]: f for f in bidding.check_bidding(entry, **kw)}


def test_method_and_competition_against_the_plan_row():
    ok = check({"method": "RFB", "competition": "international"}, plan=PLAN)
    assert ok["R-22"]["result"] == ok["R-24"]["result"] == "pass"
    bad = check({"method": "RFP", "competition": "national"}, plan=PLAN)
    assert bad["R-22"]["result"] == bad["R-24"]["result"] == "flag" and "national" in bad["R-24"]["message"] and "international" in bad["R-24"]["message"]
    assert "R-24" not in check({"competition": "national"})


def test_envelopes_and_rated_criteria_against_the_ppsd():
    assert check({"envelopes": "two", "ratedCriteria": True, "ratedCriteriaWeightPercent": 60}, contract=CONTRACT)["R-37"]["result"] == "pass"
    f = check({"envelopes": "single", "ratedCriteria": True, "ratedCriteriaWeightPercent": 40}, contract=CONTRACT)["R-37"]
    assert f["result"] == "flag" and f["message"].startswith("Envelopes: the document says single, the PPSD says two") and "40%" in f["message"] and "60%" in f["message"]
    assert "R-37" not in check({"envelopes": "two"}, contract={"id": "c", "title": "x", "category": "goods"})


def test_the_weighting_against_its_permitted_range():
    assert check({"ratedCriteria": True, "ratedCriteriaWeightPercent": 60}, contract=CONTRACT, risk="substantial")["R-14"]["result"] == "pass"
    assert check({"ratedCriteria": True, "ratedCriteriaWeightPercent": 30}, contract=CONTRACT, risk="substantial")["R-14"]["result"] == "flag"
    assert check({"ratedCriteria": True, "ratedCriteriaWeightPercent": 30}, contract=CONTRACT)["R-14"]["result"] == "not_checkable"


def test_international_bidding_without_rated_criteria():
    base = {"competition": "international", "envelopes": "two", "noticeDate": "2026-05-01"}
    assert check({**base, "ratedCriteria": False})["R-11"]["result"] == "flag"
    assert check(base)["R-11"]["result"] == "not_checkable"
    assert check({**base, "ratedCriteria": True})["R-11"]["result"] == "pass"
    assert check({**base, "ratedCriteria": False}, contract={**CONTRACT, "exemption": "vaccine"})["R-11"]["result"] == "pass"
    assert check({**base, "ratedCriteria": False, "noticeDate": "2025-02-04"})["R-11"]["result"] == "not_checkable"      # older than the edition of the Regulations the pack holds
    assert "R-11" not in check({"competition": "national", "ratedCriteria": False})


def test_two_deadlines_blanks_and_the_reference():
    f = check({"deadlines": {"notice": "2025-02-19", "dataSheet": "2025-02-26"}})["R-38"]
    assert f["result"] == "flag" and "2025-02-19" in f["message"] and "2025-02-26" in f["message"]
    assert check({"deadlines": {"notice": "2025-02-19", "dataSheet": "2025-02-19"}})["R-38"]["result"] == "pass"
    assert "R-38" not in check({"deadlines": {"notice": None, "dataSheet": "2025-02-19"}})
    f = check({"blanks": [{"text": "[insert rate]", "page": 44}, {"text": "[insert years]", "page": 45}]})["R-39"]
    assert f["result"] == "flag" and "2 blanks" in f["message"] and "page 44" in f["message"]
    assert check({"blanks": []})["R-39"]["result"] == "pass" and "R-39" not in check({})
    same = lambda ref: check({"reference": ref}, reference=PLAN["id"])["R-40"]["result"]
    assert same("ke-icta-466783-GO-RFB") == same("No. 12 (KE-ICTA-466783-GO-RFB)") == "pass" and same("KE-ICTA-459496-GO-RFB") == "flag"
    assert same("MOE/03/2023") == "not_checkable"      # the borrower's own numbering says nothing


def test_the_endpoint_uses_the_saved_plan_row_and_the_linked_contract(journey_db):
    from procintel.api.app import app
    c, base = TestClient(app), f"/v1/journey/packages/{PID}"
    ppsd.save("P181295", {"form": "long", "overallRiskRating": {"value": "substantial", "sourceText": "s"}, "contracts": [{k: v for k, v in CONTRACT.items() if k != "id"} | {"sourceText": "row"}]}, "ana")
    plan_rules.confirm_link(PID, PLAN["id"], ppsd.current("P181295")["contracts"][0]["id"], "ana")
    c.post(f"{base}/plan-checks", json={"planRow": PLAN})
    entry = {"method": "RFB", "competition": "national", "envelopes": "single", "ratedCriteria": True, "ratedCriteriaWeightPercent": 30, "noticeDate": "2025-01-07", "submissionDate": "2025-02-19",
             "reference": "KE-ICTA-466783-GO-RFB", "deadlines": {"notice": "2025-02-19", "dataSheet": "2025-02-19"}, "blanks": [{"text": "[insert rate]", "page": 44}]}
    out = c.post(f"{base}/bidding-checks", json=entry)
    assert out.status_code == 200
    got = {f["ruleId"]: f["result"] for f in out.json()["findings"]}
    assert got == {"R-30": "pass", "R-11": "flag", "R-22": "pass", "R-24": "flag", "R-37": "flag", "R-14": "flag", "R-38": "pass", "R-39": "flag", "R-40": "pass"}
    assert c.get(f"{base}/entries/4").json()["entry"]["blanks"][0]["page"] == 44
    assert all(rulepack.get().rule(r)["source"]["document"] for r in got)


def test_reading_a_file_and_refusing_junk(journey_db):
    from procintel.api.app import app
    c, url = TestClient(app), f"/v1/journey/packages/{PID}/bidding-reading"
    text = b"Request for Bids\nRFB No: KE-1\nBidding will be conducted through national competitive procurement using a Request for Bids (RFB)."
    got = c.post(url, files={"file": ("bid.txt", text)})
    assert got.status_code == 200 and got.json()["entry"]["competition"] == "national" and got.json()["isBiddingDocument"] is True and "page" not in got.json()["words"][0]
    assert c.post(url, files={"file": ("menu.txt", b"Lunch menu for the whole week and the drinks")}).json()["isBiddingDocument"] is False
    assert c.post(url, files={"file": ("x.exe", b"MZ")}).status_code == 400
    assert c.get(f"/v1/journey/packages/{PID}/entries/4").status_code == 404      # reading saves nothing


def test_a_word_document_is_read_in_its_own_order(journey_db):
    """Tables stay where they are, so the data sheet's blanks are the borrower's and the forms' are the bidders'."""
    import io

    import docx

    from procintel.api.app import app
    d = docx.Document()
    d.add_paragraph("Request for Bids (Two-Envelope Bidding Process)")
    d.add_table(rows=1, cols=2).rows[0].cells[1].text = "The Bid Security is [insert amount]"
    d.add_paragraph("Date of this Bid submission: [insert date of Bid submission]")
    d.add_table(rows=1, cols=1).rows[0].cells[0].text = "[insert Bidder's name]"
    out = io.BytesIO()
    d.save(out)
    got = TestClient(app).post(f"/v1/journey/packages/{PID}/bidding-reading", files={"file": ("bid.docx", out.getvalue())}).json()
    assert [b["text"] for b in got["blanks"]] == ["[insert amount]"] and got["entry"]["envelopes"] == "two"
