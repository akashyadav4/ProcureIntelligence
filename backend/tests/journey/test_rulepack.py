import pytest
from fastapi.testclient import TestClient

from procintel.journey import findings, rulepack


def test_pack_has_version_and_every_rule_has_a_source():
    pack = rulepack.get()
    assert pack.version
    for rule_id in pack.rule_ids():
        src = pack.rule(rule_id)["source"]
        assert src["document"] and src["edition"] and src["paragraph"], rule_id


def test_unknown_rule_raises_keyerror():
    with pytest.raises(KeyError):
        rulepack.get().rule("R-999")


def test_findings_make_rejects_a_result_outside_pass_flag_not_checkable():
    with pytest.raises(ValueError):
        findings.make("R-01", "maybe", "x")


def test_get_rule_pack_endpoint_returns_version(journey_db):
    from procintel.api.app import app
    out = TestClient(app).get("/v1/journey/rule-pack")
    assert out.status_code == 200
    assert out.json()["version"] == rulepack.get().version
    assert "4" in out.json()["notChecked"]
