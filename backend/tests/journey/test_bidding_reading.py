"""Reading a bidding document without a model. The wording is the Bank's Standard Procurement Documents', as filled in by real borrowers (Kenya, Lebanon, Türkiye, Maldives, Bhutan)."""
import pytest

from procintel.journey import bidding_reading as br

KENYA = ["Government of Kenya\nRequest for Bids\nGoods\n(One-Envelope Bidding Process)\nProcurement of: Printers\nRFB No: KE-ICTA-466783-GO-RFB\nProject: KDEAP\nIssued on: 7th January 2025",
         "3. Bidding will be conducted through national competitive procurement using a Request for Bids (RFB) as specified in the World Bank’s “Procurement Regulations for IPF Borrowers”.\n"
         "8. Bids must be delivered to the address below on or before 1000hrs East African Time 19th February 2025. Late Bids will be rejected.",
         "Section II - Bid Data Sheet (BDS)\nITB 22.1 The deadline for Bid submission is:\nDate: 19th February 2025\nTime: 1000Hrs EAT",
         "Letter of Bid\nDate of this Bid submission: [insert date (as day, month and year) of Bid submission]\nRFB No.: [insert number of RFB process]"]
MALDIVES = ["Request for Bids\nGoods\n(Two-Envelope Bidding Process)\nRFB No: MV-MoECCT-DMADD-528844-GO-RFB\nIssued on: 10th June 2026",
            "Bidding will be conducted through international competitive procurement using a Request for Bids (RFB). Bids must be delivered to the address above on or before 11:00:00 hours Maldivian Time on 23rd July 2026.",
            "ITB 32.4 The weighting to be given for Rated Criteria (including technical and non-price factors) is: 50%\nThe deadline for Bid submission is: Date: 23rd July 2026"]


def read(pages, **kw):
    return br.read_pages(pages, **kw)


def value(got, field):
    return got["entry"].get(field)


def test_a_one_envelope_national_document():
    got = read(KENYA)
    assert got["entry"] == {"method": "RFB", "competition": "national", "envelopes": "single", "noticeDate": "2025-01-07", "submissionDate": "2025-02-19", "reference": "KE-ICTA-466783-GO-RFB"}
    words = {w["field"]: w for w in got["words"]}
    assert words["competition"]["text"].startswith("Bidding will be conducted through national competitive procurement") and words["competition"]["page"] == 2
    assert words["submissionDate"]["page"] == 3 and "Date: 19th February 2025" in words["submissionDate"]["text"]
    assert got["deadlines"] == {"notice": "2025-02-19", "dataSheet": "2025-02-19"} and got["blanks"] == []
    assert any("Rated Criteria" in m for m in got["missing"])


def test_two_envelopes_with_rated_criteria_and_their_weight():
    e = read(MALDIVES)["entry"]
    assert (e["envelopes"], e["competition"], e["ratedCriteria"], e["ratedCriteriaWeightPercent"], e["submissionDate"]) == ("two", "international", True, 50.0, "2026-07-23")


@pytest.mark.parametrize("text,envelopes", [
    ("Request for Bids Works (Two-envelope Bidding Process Without Prequalification)", "two"), ("REQUEST FOR BIDS NON-CONSULTING SERVICES (TWO ENVELOPE)", "two"),
    ("The Bidder shall submit the Bid in two separate sealed envelopes (two - envelope Bidding process)", "two"), ("deliver the Bid in a single, sealed envelope (one-envelope Bidding process)", "single"),
    ("Request for Bids (Single-Envelope)", "single"), ("Put it in an envelope", None)])
def test_envelopes(text, envelopes):
    assert value(read([text]), "envelopes") == envelopes


def test_both_kinds_of_envelope_named_is_not_decided():
    got = read(["Request for Bids (One-Envelope Bidding Process)", "in two separate sealed envelopes (two-envelope Bidding process)"])
    assert "envelopes" not in got["entry"] and any("both" in m for m in got["missing"])


@pytest.mark.parametrize("written,iso", [
    ("on or before June 16, 2026 Time: 1400 Hours", "2026-06-16"), ("on or before 1100Hrs EAT on 6th March 2026", "2026-03-06"), ("on or before 14th April 2025 at 1000 hours", "2025-04-14"),
    ("on or before 27\nth\n of February 2024", "2024-02-27"), ("on or before 15:00 local time February 19, 2024", "2024-02-19"), ("on or before 26/03/2024", "2024-03-26"), ("on or before 2026-03-06", "2026-03-06"),
    ("on or before 05/06/2024", None), ("on or before 31 February 2024", None), ("on or before the date stated below", None)])
def test_dates_as_borrowers_write_them(written, iso):
    assert value(read([f"Bids must be delivered to the address below {written}. Late Bids will be rejected."]), "submissionDate") == iso


def test_a_deadline_that_differs_between_the_notice_and_the_data_sheet():
    pages = list(KENYA)
    pages[2] = pages[2].replace("19th February", "26th February")
    got = read(pages)
    assert got["deadlines"] == {"notice": "2025-02-19", "dataSheet": "2025-02-26"} and value(got, "submissionDate") == "2025-02-26"      # the data sheet is part of the contract terms


def test_the_blanks_left_in_the_borrowers_part_but_not_in_the_bidders_forms():
    pages = list(KENYA)
    pages[1] += "\nThe Bid Security is [insert amount and currency]. Employer: [state name]."
    got = read(pages)
    assert [b["text"] for b in got["blanks"]] == ["[insert amount and currency]", "[state name]"] and got["blanks"][0]["page"] == 2


def test_rated_criteria_only_when_the_document_uses_them():
    assert value(read(["using two envelope Request for Bids (RFB) with Rated Criteria as specified in the Regulations"]), "ratedCriteria") is True
    assert "ratedCriteria" not in read(["Rated Criteria are not applicable to this procurement."])["entry"]
    assert "ratedCriteria" not in read(["Nothing about them"])["entry"]


def test_a_request_for_proposals():
    e = read(["Request for Proposals\nWorks\nRFP No: X-1", "The deadline for Proposal submission is: Date: 3 May 2026"])["entry"]
    assert e["method"] == "RFP" and e["submissionDate"] == "2026-05-03" and e["reference"] == "X-1"


def test_a_blank_template_gives_no_values_but_its_blanks():
    got = read(["Request for Bids\nGoods\n(Two-Envelope Bidding Process)\nRFB No: [insert reference number from Procurement Plan]\nIssued on: [insert date]",
                "Bids must be delivered to the address below on or before [insert time and date]."])
    assert got["entry"] == {"method": "RFB", "envelopes": "two"} and len(got["blanks"]) == 3


def test_what_is_a_bidding_document():
    assert br.is_bidding_document(KENYA) and br.is_bidding_document(MALDIVES)
    assert not br.is_bidding_document(["Project Procurement Strategy for Development. Selection method: Request for Bids"])
    assert not br.is_bidding_document(["Lunch menu"])


def test_the_standard_text_of_two_envelopes_is_not_one_envelope():
    text = "Request for Bids (Two-Envelope Bidding Process). The Bid comprises two separate sealed envelopes. One envelope shall contain only information relating to the Technical Part."
    assert value(read([text]), "envelopes") == "two"


def test_a_word_split_by_the_page_layout_and_a_reference_without_a_number():
    assert value(read(["Bidding will be conducted through national competitive procureme nt using a Request for Bids (RFB)."]), "competition") == "national"
    assert "reference" not in read(["Request for Bids. Bid No : Not applicable"])["entry"]


def test_a_date_that_can_be_read_two_ways_is_named_not_guessed():
    got = read(["Request for Bids\nIssued on: 12.02.2024\nThe deadline for Bid submission is: Date: 27.03.2024"])
    assert "noticeDate" not in got["entry"] and any("12.02.2024" in m and "two ways" in m for m in got["missing"]) and value(got, "submissionDate") == "2024-03-27"


def test_rated_criteria_with_no_readable_weight_says_so():
    assert any("weighting" in m for m in read(["using Request for Bids (RFB) with Rated Criteria as specified"])["missing"])
