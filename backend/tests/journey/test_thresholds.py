from procintel.journey import thresholds as t

M = 1_000_000


def test_oprc_works_60m_substantial_is_true_and_moderate_is_false():
    assert t.oprc_level("works", 60 * M, "substantial")["result"] == "flag"
    assert t.oprc_level("works", 60 * M, "moderate")["result"] == "pass"


def test_oprc_works_exactly_50m_substantial_is_true():
    assert t.oprc_level("works", 50 * M, "substantial")["result"] == "flag"
    assert t.oprc_level("works", 50 * M - 1, "substantial")["result"] == "pass"


def test_prior_review_works_60m_true_at_every_rating():
    for risk in ("low", "moderate", "substantial", "high"):
        assert t.prior_review("works", 60 * M, risk)["result"] == "flag", risk


def test_prior_review_consulting_firm_1m_substantial_true_and_oprc_false():
    assert t.prior_review("consulting_firm", 1 * M, "substantial")["result"] == "flag"
    assert t.oprc_level("consulting_firm", 1 * M, "substantial")["result"] == "pass"


def test_long_form_works_80m_substantial_true_moderate_false():
    assert t.long_form_required("works", 80 * M, "substantial")["result"] == "flag"
    assert t.long_form_required("works", 80 * M, "moderate")["result"] == "pass"


def test_missing_risk_is_not_checkable_and_names_it():
    for fn in (t.long_form_required, t.prior_review, t.oprc_level):
        out = fn("works", 60 * M, None)
        assert out["result"] == "not_checkable" and "risk rating" in out["message"], fn.__name__


def test_missing_cost_and_unknown_category_are_not_checkable():
    assert t.oprc_level("works", None, "high")["result"] == "not_checkable"
    out = t.oprc_level("spaceship", 10 * M, "high")
    assert out["result"] == "not_checkable" and "category" in out["message"]


def test_un_agency_prior_review_flags_and_long_form_is_not_checkable():
    assert t.prior_review("un_agency", 100_000, "low")["result"] == "flag"
    assert "Annex I" in t.prior_review("un_agency", 100_000, "low")["source"]["paragraph"]
    assert t.long_form_required("un_agency", 100 * M, "low")["result"] == "not_checkable"


def test_finding_carries_source_and_pack_version():
    out = t.oprc_level("works", 60 * M, "substantial")
    assert out["rule_id"] == "R-03" and out["rule_pack_version"] and out["source"]["paragraph"]
    assert out["values"] == {"category": "works", "costUsd": 60 * M, "risk": "substantial", "thresholdUsdMillions": 50}
