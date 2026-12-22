from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.journey import findings, ppsd, ppsd_rules

M = 1_000_000


def contract(**over):
    c = {"title": "c", "category": "goods", "estimatedCostUsd": 12 * M, "competition": "international", "sourceText": "row"}
    c.update(over)
    return c


def save(contracts, **top):
    body = {"form": "long", "documentDate": "2026-09-01", "contracts": contracts,
            "overallRiskRating": {"value": "substantial", "sourceText": "rated substantial"}}
    body.update(top)
    ppsd.save("P1", body, "ana")


def by_rule(items, rule_id):
    return [f for f in items if f["ruleId"] == rule_id]


def run(today=date(2026, 12, 21)):
    return ppsd_rules.run_ppsd_checks("P1", today)


def test_r10_flags_international_12m_contract_without_emm(journey_db):
    save([contract()], earlyMarketEngagement={"value": "not_planned", "sourceText": "no EME"})
    assert by_rule(run(), "R-10")[0]["result"] == "flag"


def test_r10_passes_when_planned_and_skips_9_9m(journey_db):
    save([contract(), contract(title="small", estimatedCostUsd=9.9 * M)], earlyMarketEngagement={"value": "planned", "sourceText": "EME planned"})
    r10 = by_rule(run(), "R-10")
    assert len(r10) == 1 and r10[0]["result"] == "pass"


def test_r10_not_checkable_when_emm_not_entered(journey_db):
    save([contract()])
    assert by_rule(run(), "R-10")[0]["result"] == "not_checkable"


def test_r11_flags_international_goods_without_rated_criteria(journey_db):
    save([contract(envelopes="single")])
    out = by_rule(run(), "R-11")[0]
    assert out["result"] == "flag" and "Rated Criteria" in out["message"]


def test_r11_skips_commodities(journey_db):
    save([contract(exemption="commodity")])
    out = by_rule(run(), "R-11")[0]
    assert out["result"] == "pass" and "commodit" in out["message"]


def test_r11_passes_with_weight_and_two_envelopes(journey_db):
    save([contract(envelopes="two", ratedCriteriaWeightPercent=60)])
    assert by_rule(run(), "R-11")[0]["result"] == "pass"


def test_r12_international_works_needs_the_local_labour_assessment(journey_db):
    save([contract(category="works")], localLabourAssessment={"value": "absent", "sourceText": "none"})
    assert by_rule(run(), "R-12")[0]["result"] == "flag"
    save([contract(category="works")], localLabourAssessment={"value": "present", "sourceText": "assessed in section 2"})
    assert by_rule(run(), "R-12")[0]["result"] == "pass"


def test_r13_not_checkable_when_no_rating_and_routes_are_not_checkable(journey_db):
    ppsd.save("P1", {"form": "long", "documentDate": "2026-09-01", "contracts": [contract(category="works", estimatedCostUsd=60 * M)]}, "ana")
    out = run()
    assert by_rule(out, "R-13")[0]["result"] == "flag"
    assert {f["result"] for f in by_rule(out, "R-03")} == {"not_checkable"}


def test_routes_run_per_contract_using_the_project_rating(journey_db):
    save([contract(category="works", estimatedCostUsd=60 * M)])
    out = run()
    assert by_rule(out, "R-03")[0]["result"] == "flag" and by_rule(out, "R-03")[0]["subject"] == "P1:1:1"
    assert by_rule(out, "R-01")[0]["result"] == "pass"


def test_r14_substantial_high_value_55_percent_passes_and_85_flags(journey_db):
    save([contract(ratedCriteriaWeightPercent=55)])
    assert by_rule(run(), "R-14")[0]["result"] == "pass"
    save([contract(ratedCriteriaWeightPercent=85)])
    assert by_rule(run(), "R-14")[0]["result"] == "flag"


def test_r14_low_value_moderate_risk_range_is_20_to_30(journey_db):
    save([contract(estimatedCostUsd=2 * M, ratedCriteriaWeightPercent=25, riskRating="moderate")])
    assert by_rule(run(), "R-14")[0]["result"] == "pass"
    save([contract(estimatedCostUsd=2 * M, ratedCriteriaWeightPercent=35, riskRating="moderate")])
    assert by_rule(run(), "R-14")[0]["result"] == "flag"


def test_r27_flags_a_ppsd_dated_13_months_ago_and_passes_a_recent_one(journey_db):
    save([contract()], documentDate="2025-11-01")
    assert by_rule(run(), "R-27")[0]["result"] == "flag"
    save([contract()], documentDate="2026-09-01")
    assert by_rule(run(), "R-27")[0]["result"] == "pass"


def test_no_ppsd_raises_lookup_error(journey_db):
    with pytest.raises(LookupError):
        ppsd_rules.run_ppsd_checks("P404", date(2026, 12, 21))


def test_decide_requires_reason_for_reject_and_edit(journey_db):
    save([contract()])
    f = run()[0]
    with pytest.raises(ValueError):
        findings.decide(f["id"], "reject", "", "ana")
    with pytest.raises(ValueError):
        findings.decide(f["id"], "maybe", "x", "ana")
    done = findings.decide(f["id"], "accept", "", "ana")
    assert done["decision"] == "accept" and done["decidedBy"] == "ana" and done["decidedAt"]


def test_rerun_keeps_a_decision_when_the_finding_is_unchanged(journey_db):
    save([contract()])
    first = by_rule(run(), "R-27")[0]
    findings.decide(first["id"], "accept", "", "ana")
    again = by_rule(run(), "R-27")[0]
    assert again["decision"] == "accept"


def test_endpoints_run_checks_and_patch_a_finding(journey_db):
    from procintel.api.app import app
    c = TestClient(app)
    assert c.post("/v1/journey/projects/P1/ppsd-checks").status_code == 404
    save([contract()])
    out = c.post("/v1/journey/projects/P1/ppsd-checks").json()
    assert out["rulePackVersion"] and out["findings"]
    fid = out["findings"][0]["id"]
    assert c.patch(f"/v1/journey/findings/{fid}", json={"decision": "reject"}).status_code == 400
    ok = c.patch(f"/v1/journey/findings/{fid}", json={"decision": "reject", "reason": "not relevant"})
    assert ok.status_code == 200 and ok.json()["decision"] == "reject"
    assert c.patch("/v1/journey/findings/nope", json={"decision": "accept"}).status_code == 404


def test_findings_come_back_in_the_order_the_rules_made_them(journey_db):
    items = [findings.make(f"R-{n}", "pass", "x", subject="s") for n in ("01", "02", "03", "10", "11", "12", "13", "14", "27")]
    for _ in range(3):
        assert [f["ruleId"] for f in findings.replace("project", "PX", 2, items)] == [i["rule_id"] for i in items]


def test_stored_findings_can_be_listed_by_scope_and_step(journey_db):
    from procintel.api.app import app
    c = TestClient(app)
    findings.replace("project", "P1", 2, [findings.make("R-27", "flag", "old", subject="project")])
    findings.replace("package", "P1/X-1", 3, [findings.make("R-13", "pass", "ok", subject="a")])
    got = c.get("/v1/journey/findings", params={"scope": "project", "id": "P1", "step": 2}).json()["findings"]
    assert [f["ruleId"] for f in got] == ["R-27"]
    both = c.get("/v1/journey/findings", params={"scope": "package", "id": "P1/X-1"}).json()["findings"]
    assert [f["step"] for f in both] == [3]
    assert c.get("/v1/journey/findings", params={"scope": "galaxy", "id": "P1"}).status_code == 400
