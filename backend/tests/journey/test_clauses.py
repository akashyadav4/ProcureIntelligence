"""Comparing a bidding document's fixed clauses with the Bank's standard document of the same edition."""
import pytest

from procintel.journey import bidding, clauses

SCOPE = ["In connection with the Specific Procurement Notice specified in the Bid Data Sheet the Purchaser issues this bidding document for the supply of Goods.",
         "Throughout this bidding document the term in writing means communicated in written form with proof of receipt by the Purchaser."]
FUNDS = ["The Borrower has received or has applied for financing from the Bank toward the cost of the project named in the Bid Data Sheet."]
SECURITY = ["The Bidder shall furnish as part of its Bid a Bid Security in the amount and currency specified in the Bid Data Sheet.",
            "The Bid Security of unsuccessful Bidders shall be returned as promptly as possible, and no later than 28 days after the contract is signed."]
LIABILITY = ["Except in cases of criminal negligence or willful misconduct the Supplier shall not be liable for any indirect or consequential loss or damage.",
             "The aggregate liability of the Supplier to the Purchaser shall not exceed the total Contract Price stated in the Special Conditions."]


def standard(sid="goods-2023", edition="2023-07", scope=SCOPE, title="Request for Bids Goods (One-Envelope Bidding Process)", gcc=True):
    parts = {"ITB": {"titles": ["General", "Preparation of Bids"], "clauses": [{"n": "1", "heading": "Scope of Bid", "paras": scope}, {"n": "2", "heading": "Source of Funds", "paras": FUNDS},
                                                                              {"n": "3", "heading": "Bid Security", "paras": SECURITY}]}}
    if gcc:
        parts["GCC"] = {"titles": [], "clauses": [{"n": "30", "heading": "Limitation of Liability", "paras": LIABILITY}]}
    return {"id": sid, "title": title, "edition": edition, "url": f"https://bank.example/{sid}.docx", "parts": parts}


def printed(scope=SCOPE, funds=FUNDS, security=SECURITY, liability=LIABILITY):
    """The document as a PDF gives it: contents, numbers, headings in the margin, page numbers and running headers."""
    page = lambda n, body: f"Section I – Instructions to Bidders (ITB) {n}\n{body}\n"
    return ["Request for Bids\nSupply of Printers\n1. Scope of Bid ........ 2\n2. Source of Funds ...... 2\n3. Bid Security ...... 3",
            page(2, "A. General\n1. Scope of Bid 1.1 " + scope[0] + "\n1.2 " + " ".join(scope[1:])),
            page(3, "2. Source of 2.1 " + " ".join(funds)[:40] + "\nFunds " + " ".join(funds)[40:]),
            page(4, "B. Preparation of Bids\n3. Bid Security 3.1 " + security[0] + "\n(a) " + " ".join(security[1:])),
            "Section II – Bid Data Sheet\nITB 1.1 The Purchaser is the Ministry of Education.",
            "Section VIII – General Conditions\n30. Limitation of Liability 30.1 " + " ".join(liability),
            "Section IX – Special Conditions of Contract\nGCC 30.1 The amount is 100 percent."]


def compare(pages, standards=None):
    return clauses.compare(pages, standards or [standard()])


def said(segments, mark):
    return " ".join(t.strip() for m, t in segments if m == mark)


def test_an_unchanged_document_has_no_differences_whatever_its_layout():
    out = compare(printed())
    assert out["standard"]["id"] == "goods-2023" and out["differences"] == []
    assert [(p["part"], p["found"], p["clauses"], p["same"]) for p in out["parts"]] == [("ITB", True, 3, 3), ("GCC", True, 1, 1)]


def test_a_changed_number_is_shown_on_both_sides_with_its_page():
    changed = [SECURITY[0], SECURITY[1].replace("28 days", "90 days")]
    out = compare(printed(security=changed))
    assert len(out["differences"]) == 1
    d = out["differences"][0]
    assert (d["part"], d["clause"], d["heading"], d["kind"], d["page"]) == ("ITB", "3", "Bid Security", "changed", 4)
    assert said(d["standard"], "only") == "28" and said(d["document"], "only") == "90"
    assert said(d["standard"], "both").startswith("The Bid Security of unsuccessful") and "signed." in said(d["document"], "both")


def test_a_removed_paragraph_is_missing():
    out = compare(printed(liability=LIABILITY[:1]))
    d, = out["differences"]
    assert (d["part"], d["clause"], d["kind"]) == ("GCC", "30", "missing") and d["document"] == [] and "aggregate liability" in said(d["standard"], "only")


def test_added_text_is_shown_as_added():
    extra = "The Supplier shall in addition pay the Purchaser liquidated damages of two percent for each day of delay without any limit whatsoever."
    out = compare(printed(liability=[LIABILITY[0], LIABILITY[1] + " " + extra]))
    d, = out["differences"]
    assert out["summary"]["clauses"] == ["GCC 30"] and d["kind"] == "added" and "without any limit" in said(d["document"], "only") and said(d["standard"], "only") == ""


def test_a_removed_not_is_found():
    out = compare(printed(liability=[LIABILITY[0].replace("shall not be liable", "shall be liable"), LIABILITY[1]]))
    d, = out["differences"]
    assert said(d["standard"], "only") == "not" and d["kind"] == "changed"


def test_words_broken_by_the_pdf_and_other_quotes_are_the_same():
    broken = [SCOPE[0].replace("Procurement", "Pro curement"), SCOPE[1].replace("in writing", "“in writing”").replace("written form", "writ-\nten form")]
    assert compare(printed(scope=broken))["differences"] == []


def test_a_whole_part_that_is_not_there_is_said_and_not_listed_clause_by_clause():
    out = compare([p for p in printed() if "Limitation of Liability 30.1" not in p])
    assert [(p["part"], p["found"]) for p in out["parts"]] == [("ITB", True), ("GCC", False)] and out["differences"] == []


def test_the_edition_with_the_same_words_is_chosen_and_a_newer_one_is_named():
    newer = standard("goods-2025", "2025-03", [SCOPE[0].replace("supply of Goods", "supply of Goods using Rated Criteria in two envelopes"), SCOPE[1]], "Request for Bids Goods (Two-Envelope Bidding Process)")
    works = standard("works-2025", "2025-09", ["Another text about works altogether that shares nothing with goods at all in any way."] , "Request for Bids Works")
    out = compare(printed(), [newer, standard(), works])
    assert out["standard"]["id"] == "goods-2023" and out["later"] == [{"title": newer["title"], "edition": "2025-03", "url": newer["url"]}]
    assert compare(printed(), [standard()])["later"] == []


def test_a_document_not_built_on_a_standard_is_not_compared():
    out = compare(["Request for Bids for the supply of printers under national rules of our own, with our own words in every one of the clauses."] * 3)
    assert out["standard"] is None and out["differences"] == [] and out["parts"] == []


def test_the_stored_standards_hold_what_their_contents_lists_name():
    held = clauses.held()
    assert len(held) == 29 and len({s["id"] for s in held}) == 29
    for s in held:
        assert s["url"].startswith(("https://thedocs.worldbank.org/", "https://pubdocs.worldbank.org/")) and {"ITB", "FC"} <= set(s["parts"])
        assert all(c["paras"] and all(isinstance(t, str) for t in c["paras"]) for p in s["parts"].values() for c in p["clauses"])
    goods = next(s for s in held if s["id"].endswith("GOODS-Two-Envelope-July-2023"))
    assert [len(goods["parts"][p]["clauses"]) for p in ("ITB", "FC", "GCC")] == [50, 1, 37]


SUMMARY = {"standard": "Request for Bids Goods", "edition": "2023-07", "laterEditions": [], "clauses": ["ITB 3", "GCC 30"], "count": 3, "partsNotFound": []}


def r46(**over):
    return next((f for f in bidding.check_bidding({"clauses": SUMMARY | over}) if f["rule_id"] == "R-46"), None)


def test_the_finding_names_the_clauses_that_differ():
    f = r46()
    assert f["result"] == "flag" and "ITB 3" in f["message"] and "July 2023" in f["message"] and f["values"]["count"] == 3 and "2.2" in f["source"]["paragraph"]
    assert r46(clauses=[], count=0)["result"] == "pass"


def test_a_part_not_found_or_no_standard_is_never_a_pass():
    assert r46(clauses=[], count=0, partsNotFound=["General Conditions"])["result"] == "flag"
    assert r46(standard=None, edition=None, clauses=[], count=0)["result"] == "not_checkable"
    assert not [f for f in bidding.check_bidding({}) if f["rule_id"] == "R-46"]


@pytest.mark.parametrize("n,shown", [(3, "ITB 1, ITB 2, ITB 3"), (12, "and 4 more")])
def test_a_long_list_of_clauses_is_shortened(n, shown):
    assert shown in r46(clauses=[f"ITB {i}" for i in range(1, n + 1)], count=n)["message"]


def test_footnotes_and_list_letters_of_the_printed_page_are_not_differences():
    note = "A nominated sub-contractor is one that the bidder names in its bid because it brings specific experience."
    pages = printed(scope=[SCOPE[0], SCOPE[1].replace("means", "means2")], security=[SECURITY[0], "b. " + SECURITY[1].replace("promptly as", "promptly 2 " + note.replace("nominated", "nomi nated") + " as")])
    assert compare(pages, [standard() | {"notes": [note]}])["differences"] == []


@pytest.mark.parametrize("word", ["not", "or", "no"])
def test_a_small_word_put_in_is_never_taken_for_layout(word):
    out = compare(printed(liability=[LIABILITY[0], LIABILITY[1].replace("Supplier to", f"Supplier {word} to")]))
    assert [said(d["document"], "only") for d in out["differences"]] == [word]


def test_a_changed_reference_to_a_clause_is_found():
    std = [SCOPE[0], SCOPE[1] + " See ITB 22.1 for the address."]
    d, = compare(printed(scope=[std[0], std[1].replace("22.1", "21.1")]), [standard(scope=std)])["differences"]
    assert "22" in said(d["standard"], "only") and "21" in said(d["document"], "only")


def test_a_not_put_in_beside_a_heading_that_holds_one_is_found():
    std = standard()
    std["parts"]["GCC"]["clauses"][0]["side"] = ["Supplier Not to be Liable"]
    d, = compare(printed(liability=[LIABILITY[0], LIABILITY[1].replace("Supplier to", "Supplier not to")]), [std])["differences"]
    assert said(d["document"], "only") == "not"


def r47(later, notice="2025-06-01"):
    entry = {"clauses": SUMMARY | {"laterEditions": later}} | ({"noticeDate": notice} if notice else {})
    return next((f["result"] for f in bidding.check_bidding(entry) if f["rule_id"] == "R-47"), None)


def test_an_edition_replaced_before_the_document_was_issued_is_flagged():
    assert r47(["2025-03"]) == "flag" and r47(["2025-09"]) == "pass" and r47([]) == "pass"
    assert r47(["2025-06"]) == "pass"                 # the month of the new edition itself does not settle it
    assert r47(["2025-03"], None) == "not_checkable"


def test_reading_a_file_gives_the_comparison_and_no_pages_for_a_word_file(monkeypatch):
    from procintel.journey import bidding_source
    monkeypatch.setattr(clauses, "held", lambda: [standard()])
    text = "\n".join(printed(security=[SECURITY[0], SECURITY[1].replace("28 days", "90 days")])).encode()
    out = bidding_source.from_file("rfb.txt", text)["clauses"]
    assert out["summary"]["clauses"] == ["ITB 3"] and "page" not in out["differences"][0]


def test_a_heading_printed_in_pieces_out_of_order_is_not_added_text():
    std = standard()
    std["parts"]["GCC"]["clauses"][0]["heading"] = "Notification of Intention to Award"
    pages = printed(liability=[LIABILITY[0].replace("the Supplier", "to Award Intention the Supplier"), LIABILITY[1]])
    assert compare(pages, [std])["differences"] == []


def test_the_words_are_shown_spaced_as_they_were_written():
    std = [SCOPE[0], SCOPE[1] + " See ITB 22.1 for the Bidder’s address."]
    d, = compare(printed(scope=[std[0], std[1].replace("address", "office")]), [standard(scope=std)])["differences"]
    assert "See ITB 22.1 for the Bidder’s " in "".join(t for _, t in d["standard"]) and "See ITB 22.1 for the Bidder’s office." in "".join(t for _, t in d["document"])


def test_the_clauses_are_taken_from_a_word_file_by_its_contents_list(tmp_path):
    import docx

    from procintel.journey import standards_build
    d = docx.Document()
    d.styles.add_style("toc 2", 1)
    for style, text in [("Normal", "STANDARD PROCUREMENT DOCUMENT"), ("Normal", "Request for Bids Goods"), ("Normal", "This document is subject to copyright."), ("Normal", "July 2023"), ("Normal", "June 2021"),
                        ("Normal", "Section I - Instructions to Bidders"), ("toc 2", "1. Scope of Bid 7"), ("toc 2", "2. Source of Funds 8"), ("Normal", "General"), ("Normal", "Scope of Bid")]:
        d.add_paragraph(text, style=style)
    row = d.add_table(rows=1, cols=2).rows[0]
    row.cells[0].text, row.cells[1].text = "Side heading", "The Purchaser issues this bidding document."
    for text in ("Source of Funds", "The Borrower has received financing.", "Section II - Bid Data Sheet", "ITB 1.1 The Purchaser is named here."):
        d.add_paragraph(text)
    d.save(tmp_path / "a.docx")
    out = standards_build.read(tmp_path / "a.docx")
    assert out["edition"] == "2023-07" and set(out["parts"]) == {"ITB"}
    found, titles = out["parts"]["ITB"]
    assert [(c["n"], c["heading"], c["side"], c["paras"]) for c in found] == [("1", "Scope of Bid", ["Side heading"], ["The Purchaser issues this bidding document."]),
                                                                              ("2", "Source of Funds", [], ["The Borrower has received financing."])]
