"""Reading a package's row from the Bank's published plan. The cells are copied from real plans (P164824 Serbia, P157043 Peru, P166170 Eswatini)."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.journey import methods, plan_reading, plan_rules
from procintel.packages import plan_table
from procintel.packages.plan_source import Plan, PlanUnavailable

PID = "P164824/SER-EDGE-RFB-G-25-56"
HEAD = ["Activity Reference No. /\nDescription", "Loan / Credit N\no.", "Component", "Review Type", "Method", "Market Approac\nh", "Procurement Pro\ncess", "Prequalification\n(Y/N)",
        "Estimated Amount (US$)", "Actual Amount (US$)", "Process St\natus", "Specific Procurement Notice\n/ Invitation", None, "Proposal Submission / Opening\n/ Minutes", None,
        "Bid Evaluation Report and Recommendation for\nAward", None, "Signed Contract", None, "Contract Completion", None]
SERBIA = ["SER-EDGE-RFB-G-25-56 / Act\nive-Active Data Solution Syst\nem", "IBRD / 89470", "Foundations", "Prior", "Request for Bids", "Open - Internationa\nl", "Single Stage - Two E\nnvelope", "",
          "3,000,000.00", "0.00", "Under Revie\nw", "2025-06-06", "2025-07-21", "2025-07-18", "2025-08-29", "2025-09-30", "2025-10-28", "2025-11-04", "2025-11-14", "2026-05-22", ""]


def variant(**cells):
    row = list(SERBIA)
    for i, v in cells.items():
        row[int(i[1:])] = v
    return row


PLAN = Plan("40088185", "Procurement Plan", "2026-02-23", "https://documents.worldbank.org/x.pdf", "Country: Serbia\n2019-07-10\nBank’s Approval Date of the Original Procurement Plan:\n2026-02-23\nRevised Plan Date(s): (comma delineated, leave blank if none)\nProject ID: P164824", "txt")


def read(row=SERBIA, plan=PLAN, package_id=PID):
    return plan_reading.read(package_id, plan_fn=lambda _: plan, table_fn=lambda *_: plan_table.rows_of([[HEAD, row]]))


def test_a_real_row_gives_every_value_with_the_words_it_came_from():
    out = read()
    assert out["planRow"] == {"id": "SER-EDGE-RFB-G-25-56", "title": "Active-Active Data Solution System", "method": "RFB", "reviewType": "prior", "competition": "international", "estimatedCostUsd": 3000000.0,
                              "plannedDates": {"notice": "2025-06-06", "bidOpening": "2025-07-18", "evaluationReport": "2025-09-30", "contractSigning": "2025-11-04"},
                              "planDate": "2026-02-23", "planVersion": "update",
                              "sourceText": out["planRow"]["sourceText"]}
    assert "Request for Bids" in out["planRow"]["sourceText"] and "Open - International" in out["planRow"]["sourceText"]
    words = {w["field"]: (w["column"], w["text"]) for w in out["words"]}
    assert words["reviewType"] == ("Review Type", "Prior") and words["estimatedCostUsd"] == ("Estimated Amount (US$)", "3,000,000.00")
    assert out["plan"]["url"].startswith("https://") and out["plan"]["date"] == "2026-02-23" and out["envelopes"] == "two" and out["status"] == "Under Review"
    assert "award" not in out["planRow"]["plannedDates"] and any("award date" in m for m in out["missing"])


def test_planned_dates_are_used_never_the_actual_ones():
    out = read(variant(c11="", c12="2025-07-21"))
    assert "notice" not in out["planRow"]["plannedDates"] and any("notice" in m for m in out["missing"])
    assert out["actualDates"]["notice"] == "2025-07-21"   # given apart, for the outcome of step 8


@pytest.mark.parametrize("review,method,market,want", [
    ("Previa", "Solicitud de ofertas", "Open - National", ("prior", "RFB", "national")), ("Posterior", "Solicitud de cotizaciones", "Limited", ("post", "RFQ", "limited")),
    ("Post", "Individual", "Open", ("post", "INDV", "open")), ("Post", "Direct Selection", "Direct - International", ("post", "DIR", "direct")),
    ("Posterior", "Selección basada en calificaciones de consul\ntores", "Limited - National", ("post", "CQS", "limited")),
    ("Prior", "Selección basada en calidad y costo", "Open - Internationa\nl", ("prior", "QCBS", "international"))])
def test_words_in_english_and_spanish_plans(review, method, market, want):
    r = read(variant(c3=review, c4=method, c5=market))["planRow"]
    assert (r["reviewType"], r["method"], r["competition"]) == want


def test_an_unknown_word_or_a_blank_is_left_out_and_said_so():
    out = read(variant(c3="Autre", c5="", c8=""))
    assert not {"reviewType", "competition", "estimatedCostUsd"} & set(out["planRow"])
    assert any("review type" in m and "Autre" in m for m in out["missing"]) and any("estimated cost" in m for m in out["missing"])


def test_a_zero_amount_is_not_an_estimate():
    assert "estimatedCostUsd" not in read(variant(c8="0.00"))["planRow"]


def test_a_cancelled_package_is_called_out():
    for word in ("Canceled", "Cancelado"):
        assert read(variant(c10=word))["cancelled"] is True
    assert read()["cancelled"] is False


def test_a_package_that_is_not_in_the_plan_and_two_rows_with_the_same_reference():
    with pytest.raises(LookupError):
        read(package_id="P164824/OTHER")
    two = lambda *_: plan_table.rows_of([[HEAD, SERBIA, variant(c3="Post")]])
    with pytest.raises(plan_reading.Ambiguous):
        plan_reading.read(PID, plan_fn=lambda _: PLAN, table_fn=two)


def test_a_plan_whose_table_cannot_be_read():
    with pytest.raises(PlanUnavailable):
        plan_reading.read(PID, plan_fn=lambda _: PLAN, table_fn=lambda *_: None)


def test_an_original_plan_is_not_called_an_update():
    text = "Country: Serbia\n2026-02-23\nBank’s Approval Date of the Original Procurement Plan:\n\nRevised Plan Date(s): (comma delineated, leave blank if none)\n2017-05-23 GPN Date"
    assert read(plan=Plan("1", None, "2026-02-23", "https://documents.worldbank.org/x.pdf", text, "txt"))["planRow"].get("planVersion") is None


def test_r26_only_asks_for_18_months_from_an_initial_plan(journey_db):
    run = lambda **row: [f for f in plan_rules.run_plan_checks(PID, {"id": "x", **row}, date(2026, 12, 22)) if f["ruleId"] == "R-26"][0]
    year = {"periodFrom": "2025-01-01", "periodTo": "2025-12-31", "planDate": "2026-02-23"}
    assert run(**year)["result"] == "flag"
    assert run(**year, planVersion="update")["result"] == "pass"
    only_date = run(planDate="2026-02-23", planVersion="update")
    assert only_date["result"] == "pass" and "18" not in only_date["message"]
    assert run(planDate="2025-02-23", planVersion="update")["result"] == "flag"
    assert run(planDate="2026-02-23")["result"] == "not_checkable"


def test_the_benchmark_uses_the_evaluation_report_when_the_plan_has_no_award_date(journey_db):
    rows = [{"key": "bidding", "median": 120.0, "p90": 300.0, "n": 40, "scope": "all packages"}]
    f = [f for f in plan_rules.run_plan_checks(PID, {"id": "x", "plannedDates": {"notice": "2025-06-06", "evaluationReport": "2025-09-30"}}, date(2026, 12, 22), stage_rows=rows) if f["ruleId"] == "R-29"][0]
    assert f["values"]["plannedDays"] == 116 and "evaluation report" in f["message"]


def test_the_endpoint(journey_db, monkeypatch):
    from procintel.api.app import app
    c, url = TestClient(app), f"/v1/journey/packages/{PID}/plan-row"
    monkeypatch.setattr(plan_reading, "latest_plan", lambda _: PLAN)
    monkeypatch.setattr(plan_table, "table", lambda *_: plan_table.rows_of([[HEAD, SERBIA]]))
    got = c.get(url)
    assert got.status_code == 200 and got.json()["planRow"]["method"] == "RFB"
    assert c.get("/v1/journey/packages/P164824/NOPE/plan-row").status_code == 404
    monkeypatch.setattr(plan_table, "table", lambda *_: None)
    assert c.get(url).status_code == 422
    row = got.json()["planRow"]
    assert c.post(f"/v1/journey/packages/{PID}/plan-checks", json={"planRow": row}).status_code == 200


def test_methods_written_without_spaces_or_accents():
    assert methods.code("Selecciónbasadaencalidadycosto") == "QCBS" and methods.code("Consultant Qualification Selection") == "CQS"


def test_a_row_is_found_when_the_row_above_spills_into_its_cell():
    row = variant(c0="a CGM.\nSER-EDGE-RFB-\nG-25-56 / Active-Active Data")
    out = read(row)
    assert out["planRow"]["id"] == "SER-EDGE-RFB-G-25-56" and out["planRow"]["title"] == "Active-Active Data"
    with pytest.raises(LookupError):
        read(row, package_id="P164824/G-25-5")


def test_a_package_the_plan_mentions_but_whose_row_cannot_be_read_is_not_called_absent():
    mentions = Plan("1", None, "2026-02-23", "https://documents.worldbank.org/x.pdf", "Goods\nSER-EDGE-\nRFB-G-99 / Printers\nCONS IND 1.1.7.5 Someone", "txt")
    with pytest.raises(PlanUnavailable, match="mentions this package"):
        read(plan=mentions, package_id="P164824/SER-EDGE-RFB-G-99")
    with pytest.raises(LookupError):
        read(plan=mentions, package_id="P164824/CONS IND 1.1.7")


def test_portuguese_words():
    assert read(variant(c3="Posterior", c4="Solicitação de Cot\nações"))["planRow"]["method"] == "RFQ"


@pytest.mark.parametrize("review,method,want", [
    ("A priori", "Appel d'offres", ("prior", "RFB")), ("A posteriori", "Demande de prix", ("post", "RFQ")), ("A posteriori", "Sélection fondée sur la qualité et le\ncoût", ("post", "QCBS")),
    ("A posteriori", "Passation de marché de gré à gré", ("post", "DIR")), ("A posteriori", "Individuel", ("post", "INDV")), ("Prior", "UN Agencies (Direct)", ("prior", "UN"))])
def test_words_in_french_plans(review, method, want):
    r = read(variant(c3=review, c4=method))["planRow"]
    assert (r["reviewType"], r["method"]) == want


def test_the_old_name_for_international_bidding_is_the_same_method():
    assert methods.code("ICB") == "RFB"


def test_the_live_row_is_used_when_an_earlier_attempt_was_cancelled():
    rows = lambda *states: (lambda *_: plan_table.rows_of([[HEAD, *(variant(c10=s, c11=f"2025-06-0{i + 1}") for i, s in enumerate(states))]]))
    got = lambda *states: plan_reading.read(PID, plan_fn=lambda _: PLAN, table_fn=rows(*states))
    out = got("Annulé", "Signé")
    assert out["planRow"]["plannedDates"]["notice"] == "2025-06-02" and out["cancelled"] is False
    assert any("cancelled" in m for m in out["missing"])
    for states in (("Canceled", "Canceled"), ("Signed", "Signed")):
        with pytest.raises(plan_reading.Ambiguous):
            got(*states)
    assert read(variant(c10="Annulé"))["cancelled"] is True
