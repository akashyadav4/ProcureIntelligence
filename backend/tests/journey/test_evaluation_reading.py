"""Reading an evaluation report without a model. The labels are those of the Bank's Procurement Evaluation Report template (May 2024) and of the older Standard Bid Evaluation Form."""
import pytest

from procintel.journey import evaluation_reading as er

TEMPLATE_2024 = ["Procurement Evaluation Report\nand Recommendation\nCountry: Kenya\nName of Project: KDEAP\nActivity Title: Printers\nActivity Reference No.: KE-ICTA-466783-GO-RFB\n"
                 "Identification Number: 12\nDate of Submission: 14 April 2025\nName of Borrower Agency: ICT Authority\nRecommendation: award to Alpha Office Ltd",
                 "Procurement Method   Request for Bids\nPrior Review   Yes\n 3.  Proposals / bids received   5\n 4. Withdrawal, Substitution   • Withdrawals  0",
                 "Form 6: Bid/Proposal Submission and Opening\n1. Deadline for submission\n a. Single Stage [One Envelope or Two envelope)   19 February 2025, 10:00\n"
                 "2. Bid/Proposal opening\n a. Single Stage One Envelope\n b. Single Stage Two envelope\n (i) Technical Proposal   19 February 2025\n (ii) Financial Proposal   20 March 2025\n"
                 "3. Record of bid/ opening, date sent to Bank   21 February 2025\n4. Number of bids/proposals submitted   5\n"
                 "5. Bids/Proposals valid until\n a. originally specified date   19 June 2025\n b. extensions, if any   19 July 2025\n c. date of Bank’s no-objection, if required   1 June 2025",
                 "Form 26: Proposed Contract Award\n1. Most Advantageous Bid / Proposal Name (of Bidder / Proposer)   Alpha Office Ltd\n Currency(ies) Amount(s) or %\n"
                 "6. Bid/Proposal Price(s) (Read-out)  KES 44,000,000\n7. Corrections for Errors10  KES 1,300,000\n10. Proposed Award12   KES 45,300,000.50\nSignatures of Evaluation Committee Members"]
FORM_1996 = ["Bid Evaluation Report and Recommendation for Award of Contract\nName of Project: Roads\nContract Name: Lot 2\nIdentification Number: RW-RTDA-273243-CW-RFB\nDate of Submission: May 29, 2023",
             "3.1 Bid submission deadline\n(a) original date, time  March 1, 2023 10:00\n(b) extensions, if any  March 15, 2023 10:00\n3.2 Bid opening date, time  March 15, 2023 10:30\n"
             "3.3 Record of bid opening, date sent to Bank\n3.4 Number of bids submitted   4\n3.5 Bid validity period (days or weeks)\n(a) originally specified  120 days",
             "Table 13. Proposed Contract Award\n1. Lowest evaluated responsive bidder (proposed for contract award).\n11. Proposed Award5   USD 1,200,000\n12. Disbursement Category6  1"]


def entry(pages):
    return er.read_pages(pages)["entry"]


def test_the_2024_template():
    got = er.read_pages(TEMPLATE_2024)
    assert got["entry"] == {"evaluationReportDate": "2025-04-14", "submissionDate": "2025-02-19", "openingDate": "2025-02-19", "financialOpeningDate": "2025-03-20", "bidValidUntil": "2025-07-19",
                            "bidsReceived": 5, "method": "RFB", "reference": "KE-ICTA-466783-GO-RFB", "recommendedAmount": 45300000.5, "recommendedCurrency": "KES"}
    pages = {w["field"]: w["page"] for w in got["words"]}
    assert pages["evaluationReportDate"] == 1 and pages["bidsReceived"] == 2 and pages["recommendedAmount"] == 4 and got["missing"] == []


def test_the_1996_form():
    got = er.read_pages(FORM_1996)
    assert got["entry"] == {"evaluationReportDate": "2023-05-29", "submissionDate": "2023-03-15", "openingDate": "2023-03-15", "bidsReceived": 4, "reference": "RW-RTDA-273243-CW-RFB",
                            "recommendedAmount": 1200000.0, "recommendedCurrency": "USD", "recommendedAmountUsd": 1200000.0}
    assert any("valid until" in m for m in got["missing"])


def test_no_bidder_is_ever_named():
    pages = TEMPLATE_2024 + ["Five (5) bids were received from Alpha Office Ltd and Beta Supplies. The deadline for submission of bids, which Alpha Office Ltd asked to move, was 19 February 2025."]
    assert "Alpha" not in str(er.read_pages(pages)) and "Beta" not in str(er.read_pages(pages))


@pytest.mark.parametrize("text,n", [("Five (5) bids were received by the deadline", 5), ("A total of 12 proposals were submitted", 12), ("Three bids were received", 3), ("Number of bids submitted: 7", 7),
                                    ("3. Proposals / bids received   4. Withdrawal, Substitution", None), ("4. Number of bids/proposals submitted 5. Bids/Proposals valid until", None),
                                    ("Only two bids were rejected", None)])
def test_the_number_of_bids_and_never_the_next_items_number(text, n):
    assert entry([text]).get("bidsReceived") == n


def test_two_different_counts_are_not_decided():
    got = er.read_pages(["Number of bids submitted: 5", "Six (6) bids were received"])
    assert "bidsReceived" not in got["entry"] and any("5" in m and "6" in m for m in got["missing"])


def test_two_awards_are_not_added_or_chosen():
    got = er.read_pages(["11. Proposed Award5  USD 1,200,000", "11. Proposed Award5  USD 900,000"])
    assert "recommendedAmount" not in got["entry"] and any("more than one" in m for m in got["missing"])


@pytest.mark.parametrize("written,amount", [("KES 45,300,000", 45300000), ("EUR 1.234.567,89", 1234567.89), ("XOF 25 000 000", 25000000), ("USD 1,200,000.00", 1200000), ("US$ 950000", 950000),
                                            ("EUR 1.234", None), ("USD", None), ("45,300,000", None)])
def test_amounts_as_borrowers_write_them(written, amount):
    assert entry([f"10. Proposed Award12 {written} Signatures of Evaluation Committee"]).get("recommendedAmount") == amount


def test_a_date_read_two_ways_is_named():
    got = er.read_pages(["Evaluation Report\nDate of Submission: 05/06/2024"])
    assert "evaluationReportDate" not in got["entry"] and any("05/06/2024" in m for m in got["missing"])


def test_the_blank_template_states_nothing():
    blank = ["Procurement Evaluation Report\nActivity Reference No.:\nIdentification Number:\nDate of Submission:\nName of Borrower Agency:\nRecommendation:\n[Specify the Recommendation]",
             "Procurement Method\nPrior Review [Yes / No]\n3. Proposals / bids received\n4. Withdrawal\n1. Deadline for submission\n2. Bid/Proposal opening\n4. Number of bids/proposals submitted\n"
             "5. Bids/Proposals valid until\nSignatures of Evaluation Committee Members\nDate: [enter date]\n10. Proposed Award12\nSignatures"]
    assert entry(blank) == {} and er.is_evaluation_report(blank)


def test_what_is_an_evaluation_report():
    assert er.is_evaluation_report(TEMPLATE_2024) and er.is_evaluation_report(FORM_1996)
    assert not er.is_evaluation_report(["Request for Bids\nGoods\nRFB No: X-1", "The Bid evaluation report is confidential. Number of bids"])
    assert not er.is_evaluation_report(["Lunch menu"])


def test_the_blank_1996_form_states_nothing_either():
    form = ["Bid Evaluation Report and Recommendation for Award of Contract\nIdentification Number:\nDate of Submission:", "How to use: see the Instructions to Bidders and the Bid Data Sheet.\n"
            "1.7 Contract number (identification)\n1.8 Contract description\n1.10 Method of procurement (check one)   ICB   LIB   Other\n1.11 Prior review required  Yes  No\n3.4 Number of bids submitted\n3.5 Bid validity period"]
    assert entry(form) == {} and er.is_evaluation_report(form)
