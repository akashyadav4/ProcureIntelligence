"""Which rules apply at a step: the paragraph in plain words, where it is, and whether it applies to this package as far as PRISM knows."""
from fastapi.testclient import TestClient

from procintel.journey import rule_lookup, rulepack

PID = "P181295/KE-ICTA-466783-GO-RFB"


def look(**facts):
    return {r["id"]: r for r in rule_lookup.rules(facts)}


def test_every_rule_says_where_it_is_and_links_to_the_page():
    for r in rule_lookup.rules({}):
        s = r["source"]
        assert r["title"] and r["says"] and r["when"] and set(r["steps"]) <= set(range(1, 9)) and r["steps"], r["id"]
        assert s["document"] and s["edition"] and s["effective"] and s["paragraph"] and s["page"] > 0, r["id"]
        assert s["url"] is None or (s["url"].startswith("https://") and "worldbank.org/" in s["url"] and s["url"].endswith(f"#page={s['page']}")), r["id"]


def test_every_regulation_a_check_cites_can_be_looked_up():
    cited = {i for i in rulepack.get().rule_ids() if rulepack.get().rule(i)["source"]["document"] != "PRISM Procurement Journeys"}
    listed = {c for r in rule_lookup.rules({}) for c in r["checks"]}
    assert cited == listed


def test_a_check_and_its_paragraph_name_the_same_document_and_edition():
    by_check = {}
    for r in rule_lookup.rules({}):
        for c in r["checks"]:
            by_check.setdefault(c, []).append(r["source"])
    for c, sources in by_check.items():
        own = rulepack.get().rule(c)["source"]
        assert any((s["document"], s["edition"]) == (own["document"], own["edition"]) for s in sources), c


def test_a_rule_applies_does_not_or_depends():
    assert look(competition="international")["bidding-period"]["applies"] == "yes"
    assert look(competition="national")["bidding-period"]["applies"] == "no"
    assert look(competition="limited")["bidding-period"]["applies"] == "depends"
    assert look()["bidding-period"]["applies"] == "depends"
    assert look(reviewType="prior", category="works")["no-objection-first"]["applies"] == "yes" and look(reviewType="post")["no-objection-first"]["applies"] == "no"
    assert look(envelopes="two")["second-envelope"]["applies"] == "yes" and look(envelopes="single")["second-envelope"]["applies"] == "no"


def test_every_condition_must_hold_and_one_that_fails_is_enough_to_rule_it_out():
    assert look(competition="international", estimatedCostUsd=12e6)["early-market-engagement"]["applies"] == "yes"
    assert look(competition="international", estimatedCostUsd=2e6)["early-market-engagement"]["applies"] == "no"
    assert look(competition="international")["early-market-engagement"]["applies"] == "depends"
    assert look(estimatedCostUsd=2e6)["early-market-engagement"]["applies"] == "no"


def test_a_rule_with_no_condition_applies_to_all_and_one_prism_cannot_judge_depends():
    assert look()["late-bids"]["applies"] == "yes"
    assert look(competition="international", reviewType="prior")["oprc-clearance"]["applies"] == "depends"


def test_direct_selection_has_no_standstill():
    assert look(method="Direct Selection")["standstill"]["applies"] == "no" and look(method="RFB")["standstill"]["applies"] == "yes"


def test_the_endpoint_uses_what_the_specialist_entered(journey_db):
    from procintel.api.app import app
    c, base = TestClient(app), f"/v1/journey/packages/{PID}"
    c.post(f"{base}/bidding-checks", json={"competition": "international", "envelopes": "two"})
    got = c.get(f"{base}/rules").json()
    rules = {r["id"]: r for r in got["rules"]}
    assert rules["bidding-period"]["applies"] == "yes" and rules["second-envelope"]["applies"] == "yes" and rules["validity-extension"]["applies"] == "depends"
    assert got["facts"]["competition"] == "international" and "Legal Agreement" in got["note"]
    assert {r["id"]: r for r in c.get(f"{base}/rules?reviewType=prior").json()["rules"]}["validity-extension"]["applies"] == "yes"
