import pytest
from fastapi.testclient import TestClient

from procintel.journey import applicability, findings, step_state


def test_post_review_makes_steps_4_and_5_sampled():
    a = applicability.for_package("post", "RFB")
    assert a[4]["state"] == a[5]["state"] == "sampled" and "sample" in a[4]["reason"]
    assert all(a[n]["state"] == "applies" for n in (1, 2, 3, 6, 7, 8))


def test_prior_review_all_apply():
    assert {v["state"] for v in applicability.for_package("prior", "RFB").values()} == {"applies"}


def test_rfq_step_4_not_applicable_with_reason():
    a = applicability.for_package("post", "rfq")
    assert a[4]["state"] == "not_applicable" and "quotations" in a[4]["reason"]
    assert a[5]["state"] == "sampled"


def test_no_review_type_all_apply_with_reason():
    a = applicability.for_package(None, None)
    assert {v["state"] for v in a.values()} == {"applies"} and "review route not set" in a[4]["reason"]


def test_set_status_rejects_unknown_status_and_step(journey_db):
    with pytest.raises(ValueError):
        step_state.set("P1/X", 3, "finished", "ana")
    with pytest.raises(ValueError):
        step_state.set("P1/X", 9, "done", "ana")


def test_set_and_get_round_trip(journey_db):
    step_state.set("P181295/SB-HCC-458890-CS-CDS", 3, "in_progress", "ana")
    got = step_state.get("P181295/SB-HCC-458890-CS-CDS")
    assert got[3]["status"] == "in_progress" and got[3]["changedBy"] == "ana" and 1 not in got


def test_state_endpoint_counts_open_findings_and_merges_applicability(journey_db):
    from procintel.api.app import app
    c = TestClient(app)
    pid = "P181295/SB-HCC-458890-CS-CDS"
    findings.replace("project", "P181295", 2, [findings.make("R-27", "flag", "old", subject="project")])
    findings.replace("package", pid, 3, [findings.make("R-13", "not_checkable", "x", subject="a"), findings.make("R-13", "pass", "y", subject="b")])
    assert c.put(f"/v1/journey/packages/{pid}/state/3", json={"status": "in_progress"}).status_code == 200
    out = c.get(f"/v1/journey/packages/{pid}/state", params={"reviewType": "post", "method": "RFB"}).json()
    steps = {s["step"]: s for s in out["steps"]}
    assert [s["step"] for s in out["steps"]] == list(range(1, 9)) and out["projectId"] == "P181295"
    assert steps[2]["openFindings"] == 1 and steps[3]["openFindings"] == 1       # a pass is not open
    assert steps[3]["status"] == "in_progress" and steps[1]["status"] == "not_started"
    assert steps[4]["applicability"] == "sampled" and steps[4]["title"] == "Prior review of bidding documents"
    assert c.put(f"/v1/journey/packages/{pid}/state/3", json={"status": "bogus"}).status_code == 400
