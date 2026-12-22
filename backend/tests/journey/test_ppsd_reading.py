"""Reading a PPSD without a model. The cells and sentences are copied from real PPSDs (P181237 Micronesia, P156837 Serbia, P175295 Mozambique, P168326 Tajikistan)."""
import pytest

from procintel.journey import ppsd, ppsd_reading as pr

N = None
FSM = [["Contract title, Description\nand Category", "Estimated\ncost", "Revie\nw\nType", "Procureme\nnt\nApproach /\nCompetitio\nn", "Selecti\non\nMetho\nd", "Evaluation\nMethod"],
       ["GOODS:", N, N, N, N, N], ["Office Equipment", "$30,000", "Post", "Limited", "RFQ", "LEB"], ["Sub-total", "$115,000", "", "", "", ""],
       ["CONSULTING SERVICES:", N, N, N, N, N], ["Technical Advisor Support to\nBudget Division", "$200,000", "Prior", "Open", "INDV", ""], ["Project Manager", "$1,289,195", "Post", "Direct", "Direct", ""],
       ["NON-CONSULTING SERVICES:", N, N, N, N, N]]
FSM_NEXT = [["eProcurement system & data\nand spend analysis", "$700,000", "Post", "Open", "RFB", "Rated\nCriteria"], ["Grand Total", "$5,036,070", "", "", "", ""]]
SERBIA = [["#", "Activity", "Category", "Estimate\nd Overall\nCost\n(EUR)", "Source of\nFinance –\nLoan\n(EUR)", "Prior/\nPost", "Procurement/\nSelection\nMethod"],
          ["TA 1 – Restructuring Banka", N, N, N, N, N, N], ["1", "Core Banking System for\nBPS", "Non-Consulting\nServices", "8,020,00\n0", "4,010,000", "Prior", "RFB"],
          ["4", "IT Procurement Support", "CS (IC)", "24,060", "24,060", "Post", "Open\nCompetition"], ["5", "Advisory Services", "CS (Firm)", "1,523,800", "1,523,800", "Prior", "QCBS"],
          ["6", "TA 1 – BPS (points 1–5) – Total Costs", N, "11,412,\n460", "6,600,460", "", N], ["30", "Operating costs", "OC", "24,060", "24,060", "Post", "N/A"]]
MOZ = [["S/N\nO", "Item\nDescription", "Estimate\nd cost\nMUSD", "Market\nApproach", "Selectio\nn\nMethod", "Procureme\nnt\nCategory", "Review\nby\nBank\n(Prior\n/ Post)", "Expected\nDate", "Resp"],
       ["COMPONENT 1", N, N, N, N, N, N, N, N], ["2.", "Supply of poles", "15.2", "Internation\nal – Open", "RFB", "Goods", "Prior", "20th March", "DEP"],
       ["6. International RFB\nSupply and 44.4 – Open works Prior 27th March, 2022 DEP\nInstallation works", N, N, N, N, N, N, N, N],
       ["7.", "Supervision of\nWorks Package\n1", "1.5", "Internation\nal – Open", "QCBS", "Consultant\nservices", "Prior", "", ""],
       ["9.", "Energy Efficient\nLighting", "10\n(Lot1 - 4.0;\nLot2 – 3.0)", "Internation\nal – Open", "RFB", "works", "Prior", "", "DEP"]]
TJK = [["Contract title,\nDescription and\nCategory", "Estima\nted\ncost\n(US$)", "Bank\novers\night", "Procur\nement\napproa\nch /\nCompet\nition:", "Selec\ntion\nmeth\nods:", "Evaluat\nion\nmethod\n:"],
       ["Works. Beautification\nof Hulbuk", "900,000", "Post\nreview", "National\n/ Open", "RFB", "Lowest\nevaluate\nd cost"]]


def contracts(*tables):
    return pr.contracts([(i + 1, t) for i, t in enumerate(tables)])


def test_the_bank_template_table_with_sections_and_a_second_page():
    rows, notes = contracts(FSM, FSM_NEXT)
    assert [(c["title"], c["category"], c["estimatedCostUsd"], c["bankOversight"], c.get("competition"), c.get("selectionMethod")) for c in rows] == [
        ("Office Equipment", "goods", 30000.0, "post", "limited", "RFQ"), ("Technical Advisor Support to Budget Division", "consulting_individual", 200000.0, "prior", "open", "INDV"),
        ("Project Manager", None, 1289195.0, "post", "direct", "DIR"), ("eProcurement system & data and spend analysis", "non_consulting", 700000.0, "post", "open", "RFB")]
    assert rows[0]["sourceText"] == "Office Equipment | $30,000 | Post | Limited | RFQ | LEB" and rows[3]["page"] == 2 and rows[3]["evaluationMethod"] == "Rated Criteria"
    assert any("Project Manager" in n and "category" in n for n in notes)


def test_costs_in_another_currency_are_never_copied_as_dollars():
    rows, notes = contracts(SERBIA)
    assert [c["title"] for c in rows] == ["Core Banking System for BPS", "IT Procurement Support", "Advisory Services"]
    assert all("estimatedCostUsd" not in c for c in rows) and any("EUR" in n for n in notes)
    assert "8,020,000" in rows[0]["sourceText"]
    assert (rows[0]["category"], rows[1]["category"], rows[2]["category"]) == ("non_consulting", "consulting_individual", "consulting_firm")
    assert rows[1]["competition"] == "open" and "selectionMethod" not in rows[1]


def test_costs_in_millions_and_a_row_whose_cells_ran_together():
    rows, notes = contracts(MOZ)
    assert [(c["title"], c["estimatedCostUsd"], c["category"], c["competition"]) for c in rows] == [
        ("Supply of poles", 15_200_000.0, "goods", "international"), ("Supervision of Works Package 1", 1_500_000.0, "consulting_firm", "international"), ("Energy Efficient Lighting", 10_000_000.0, "works", "international")]
    assert any("could not be read" in n and "Supply and 44.4" in n for n in notes)


def test_a_category_written_in_front_of_the_title():
    c = contracts(TJK)[0][0]
    assert (c["title"], c["category"], c["bankOversight"], c["competition"], c["evaluationMethod"]) == ("Beautification of Hulbuk", "works", "post", "national", "Lowest evaluated cost")


def test_a_cost_with_no_currency_is_left_out_and_said_so():
    table = [[h.replace("(US$)", "") if h else h for h in TJK[0]], TJK[1]]
    rows, notes = contracts(table)
    assert "estimatedCostUsd" not in rows[0] and any("currency" in n for n in notes)


def test_blank_templates_risk_tables_and_the_step_plan_are_not_contracts():
    blank = [["Contract Title, Description\nand Category", "Estimated\nCost US$ and\nRisk Rating", "Bank\nOversight", "Procurement\nApproach", "Selection\nMethods", "Evaluation\nMethod"], ["", "", "", "", "", ""]]
    risks = [["Risks", "Risk\nRating", "Risk Owner", "Mitigation", "Timeline"], ["Isolation", "S", "PIU", "x", "y"]]
    step = [["Activity Reference No. /\nDescription", "Loan", "Component", "Review Type", "Method", "Market Approach", "Estimated Amount (US$)"], ["A / b", "", "", "Post", "RFB", "Open", "1.00"]]
    assert contracts(blank, risks, step) == ([], [])


@pytest.mark.parametrize("sentence,value", [
    ("The overall procurement risk rating has been assessed as\nsubstantial and may be updated from time to time.", "substantial"), ("Procurement risk for the Project is “moderate”.", "moderate"),
    ("Table 4: Procurement Risk Analysis\nOverall Procurement Risk Rating: Substantial", "substantial"), ("The initial procurement risk rating is high due to imminent staff capacity gaps.", "high"),
    ("The overall procurement risk under the project is currently assessed as Substantial.", "substantial")])
def test_the_rating_sentence_with_its_own_words(sentence, value):
    got = pr.rating([f"Intro.\n{sentence} More text."])
    assert got["value"] == value and value in got["sourceText"].lower() and got["page"] == 1


@pytest.mark.parametrize("text", ["High rates of unemployment. Flood risk is high.", "Procurement Risk Rating: High / Substantial / Moderate / Low", "The procurement risk is not high.",
                                  "Risk rating: substantial financial management."])
def test_what_is_not_a_procurement_rating(text):
    assert pr.rating([text]) is None


def test_two_different_ratings_are_shown_not_chosen():
    got = pr.read_pages(["The procurement risk is High. After mitigation the residual procurement risk is Moderate.\nmarket"], [])
    assert "overallRiskRating" not in got["record"] and any("more than one" in m for m in got["missing"])
    assert len(got["passages"]["overallRiskRating"]) == 2


def test_judgement_calls_are_passages_to_choose_from_never_values():
    pages = ["Cover", "Market engagement was limited. Early market engagement will be held in March 2025 with bidders.\nLocal labour availability is good.", "Rated Criteria\nNot Applicable"]
    got = pr.read_pages(pages, [])
    assert not {"earlyMarketEngagement", "localLabourAssessment", "ratedCriteriaDescribed"} & set(got["record"])
    p = got["passages"]
    assert "Early market engagement will be held in March 2025" in p["earlyMarketEngagement"][0]["text"] and p["earlyMarketEngagement"][0]["page"] == 2
    assert p["localLabourAssessment"][0]["text"].startswith("Local labour") and p["ratedCriteriaDescribed"][0]["page"] == 3
    none = pr.read_pages(["Nothing here"], [])
    assert any("market engagement" in m.lower() and "does not mention" in m for m in none["missing"])


def test_the_date_and_the_form():
    got = pr.read_pages(["PPSD TEMPLATE\nShort-Form\nCountry"], [])
    assert got["record"]["form"] == "short" and "documentDate" not in got["record"] and any("date" in m for m in got["missing"])
    assert "form" not in pr.read_pages(["Project Procurement Strategy for Development"], [])["record"]
    assert pr.read_pages(["1 Project Overview\n4 Stakeholder Analysis\n6 Procurement Approach Options and Recommendations"], [])["record"]["form"] == "long"


def test_a_reading_with_every_category_saves_as_a_ppsd_record(journey_db):
    got = pr.read_pages(["Overall Procurement Risk Rating: Substantial"], [(1, TJK)])
    body = {"form": "short", **got["record"], "contracts": [{k: v for k, v in c.items() if k != "page"} for c in got["record"]["contracts"]]}
    body["overallRiskRating"].pop("page")
    assert ppsd.save("P168326", body, "ana")["contracts"][0]["title"] == "Beautification of Hulbuk"


def test_another_table_in_between_does_not_end_a_contracts_table():
    other = [["Market\nApproach", "Open", ""], ["Rated Criteria", "NA", ""]]
    more = [["8.", "Supervision 2", "1.6", "Internation\nal – Open", "QCBS", "Consultant\nservices", "Prior", "", ""]]
    rows, _ = pr.contracts([(37, MOZ), (37, other), (38, more)])
    assert rows[-1]["title"] == "Supervision 2" and rows[-1]["estimatedCostUsd"] == 1_600_000.0
    assert len(pr.contracts([(37, MOZ), (45, more)])[0]) == len(rows) - 1      # pages later it is another table


def test_a_row_split_over_two_pages_is_one_contract():
    first = [TJK[0], ["Consulting. Design and\nsupervisionof the", "525,000", "Post\nreview", "Internati\nonal/Nati", "QCBS", "Most\nadvantag"]]
    second = [["Landscape\nbeautification of three\nsites", N, N, "onal /\nOpen", N, "es"], TJK[1]]
    rows, _ = pr.contracts([(16, first), (17, second)])
    assert [c["title"] for c in rows] == ["Design and supervisionof the Landscape beautification of three sites", "Beautification of Hulbuk"]
    assert "competition" not in rows[0] or rows[0]["competition"] == "open"      # international and national: neither is chosen
    assert rows[0]["estimatedCostUsd"] == 525000.0


def test_a_method_only_consultants_use_gives_the_category_without_a_section():
    head = [["No", "Reference No", "Description", "Procurement Method", "Approach", "Estimated Amount (in US$)", "Review Type"]]
    rows, _ = contracts(head + [["1", "C-1", "Procurement Consultant", "ICS", "International", "90,000.00", "Prior"], ["2", "C-2", "Audit", "CQS", "National", "50,000.00", "Post"], ["3", "G-1", "Printers", "RFB", "National", "9,000.00", "Post"]])
    assert [c["category"] for c in rows] == ["consulting_individual", "consulting_firm", None]


def test_a_labelled_date_on_the_cover_is_the_ppsds_date():
    assert pr.read_pages(["Project Procurement Strategy\nTotal Funding: US$ 900,000 Date: June 23, 2025\n1. Preamble"], [])["record"]["documentDate"] == "2025-06-23"
    for text in ("Closing Date: June 23, 2025", "Date: soon", "GPN Date: 2025-06-23"):
        assert "documentDate" not in pr.read_pages([text], [])["record"]


def test_a_file_that_only_mentions_a_ppsd_is_not_one():
    assert not pr.is_ppsd(["PROCUREMENT ARRANGEMENT the recipient will prepare a project procurement strategy for development (PPSD). The PPSD is under preparation. Procurement risk is “moderate”. Market prices."])
    assert not pr.is_ppsd(["Procurement Plan. Activity Reference No."])
    assert pr.is_ppsd(["PPSD TEMPLATE Project Overview", "Market Analysis ... Procurement Risk Analysis ... Risk Description Description of Mitigation"])
    assert pr.is_ppsd(["Draft Ver 2.0 Project Procurement Strategy for Development", "Procurement Approach", "Market Analysis"])


def test_a_procurement_arrangement_column_and_the_low_value_table():
    sudan = [["1", "2", "3", "4", "5"], ["Ref.\nNo.", "Contract Title, Description, and\nCategory", "Category", "Estimate\nd Cost\n(in US$)", "Procurement\narrangement"],
             ["1", "Household Survey Specialists", "Consultants", "30,000", "Individual\nConsultant"]]
    low = [["Activity", "Category", "Estimated cost (US$)", "Procurement arrangement"], ["Office supplies", "Goods", "5,000", "RFQ"]]
    a, b = contracts(sudan)[0][0], contracts(low)[0][0]
    assert (a["category"], a["estimatedCostUsd"], a["selectionMethod"], a.get("lowValueLowRisk")) == ("consulting_individual", 30000.0, "INDV", None)
    assert b["lowValueLowRisk"] is True and b["selectionMethod"] == "RFQ"


def test_a_group_row_is_not_counted_beside_its_parts():
    head = ["Ref. No.", "Contract Title", "Category", "Estimated Cost (in US$)", "Procurement arrangement"]
    rows, notes = contracts([head, ["3", "Training CBS staff", N, "150,000", N], ["3-1", "CAPI Specialist", "Consultants", "90,000", "Individual Consultant"], ["3-2", "IT Equipment", "Goods", "60,000", "Request for Bids"],
                             ["Component 2", N, N, N, N], ["1", "Trainer", "Consultants", "5,000", "Individual Consultant"], ["Grand Total", N, N, "155,000", N]])
    assert [c["title"] for c in rows] == ["CAPI Specialist", "IT Equipment", "Trainer"]
    assert any("Training CBS staff" in n for n in notes) and not any("add up" in n for n in notes)


def test_a_printed_total_that_does_not_match_its_rows_is_reported():
    total = lambda text: contracts(FSM, [FSM_NEXT[0], ["Grand Total", text, "", "", "", ""]])[1]      # the rows add up to 2,219,195
    assert any("add up to US$2,219,195" in n and "US$2,019,195" in n for n in total("$2,019,195"))
    assert not any("add up" in n for n in total("$2,219,195"))


def test_a_cost_one_unlabelled_column_away_from_its_heading():
    table = [["No", "Reference No.", "Description", N, "Procurement", N, N, "Estimated", N, "Review Type"], [N, N, N, "Method", N, N, N, "Amount", N, N], [N, N, N, N, N, N, N, "(US$)", N, N],
             ["1", "CS/001", "PFM Advisor", "ICS", N, N, "120,000.00", N, N, "Post"]]
    c = contracts(table)[0][0]
    assert (c["estimatedCostUsd"], c["category"], c["bankOversight"]) == (120000.0, "consulting_individual", "post")


def test_a_contract_with_no_readable_cost_is_said_so():
    assert any("no cost" in n for n in contracts([TJK[0], ["Works. Road", "", "Post", "National", "RFB", ""]])[1])


def test_a_document_titled_ppsd_is_one_even_with_its_own_headings():
    assert pr.is_ppsd(["Public Disclosure Authorized\n      Project Procurement Strategy for Development\n1. Preamble", "2. Development Objective(s)"])
    assert not pr.is_ppsd(["The recipient will prepare a\nproject procurement strategy for development (PPSD) to inform the plan.\nMore."])


def test_a_title_that_wraps_onto_a_row_of_its_own_is_not_a_contract():
    head = ["No", "Description", "Estimated Cost (US$)", "Method", "Review Type", "Priority"]
    rows, _ = contracts([head, ["7", "Support to Islamic Finance", "90,000", "CQS", "Post", "1"], [N, "Implementation (Framework for\nSukuk Bonds)", N, N, N, "no. 3"], ["8", "Audit", "5,000", "CQS", "Post", "1"]])
    assert [c["title"] for c in rows] == ["Support to Islamic Finance Implementation (Framework for Sukuk Bonds)", "Audit"]
