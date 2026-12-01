"""Plan check (procintel.plancheck, POST /packages/{id}/plan-check): the checklist is data; a plan is read, the package is found in it,
the facts are extracted with the words they came from, history facts are computed, and each check is judged. The model is stubbed
here; what matters is what the code does with what a model might say: nothing is believed without words found in the plan."""
from __future__ import annotations

import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

from procintel.core import paths
from procintel.plancheck import config, evaluate, extract, history, locate, reader, run
from procintel.plancheck import text as T

PLAN = """Procurement Plan
1. Bank's approval date of the original procurement plan: 2018-12-13
2. Period covered by this procurement plan: first 18 months
EODP-AF-ANB-W01   Rehabilitation of Old commercial Market zone, AL-Ramadi   IBRD / 87930   Post   Request for Bids   4,348,376
Notice 2027-01-10   Bid opening 2027-03-10   Contract signature 2027-06-01
"""
PKG_ID = "P155732/EODP-AF-ANB-W01"
BENCH = {"CW": {"n": 900, "median": 120.0, "p25": 70.0, "p75": 230.0, "p90": 340.0},
         "CW/RFB": {"n": 217, "median": 112.0, "p25": 67.0, "p75": 232.0, "p90": 342.0},
         "CW/NCB": {"n": 150, "median": 80.0, "p25": 50.0, "p75": 150.0, "p90": 250.0}}
METHODS = [{"code": "RFB", "label": "Request for Bids"}, {"code": "NCB", "label": "National Competitive Bidding"}]


@pytest.fixture(autouse=True)
def data_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "DATA_DIR", tmp_path)


# --- the checklist is data ---------------------------------------------------------------------------------------------

def test_the_six_starting_checks_are_shipped_in_order():
    assert [c["id"] for c in config.checks()] == ["scope-clarity", "cost-estimate", "funding", "schedule", "procurement-approach", "responsibilities"]
    assert {c["id"]: c["history"] for c in config.checks()} == {"scope-clarity": None, "cost-estimate": None, "funding": None,
                                                                 "schedule": "schedule", "procurement-approach": "method", "responsibilities": None}


def test_an_override_file_changes_switches_off_and_adds_checks(tmp_path):
    (tmp_path / "plan_checks.json").write_text(json.dumps({"checks": [
        {"id": "funding", "enabled": False}, {"id": "schedule", "name": "Timeline"},
        {"id": "environment", "name": "Environment", "question": "Is the environmental risk dealt with?", "look_for": "A safeguards note."}]}))
    got = {c["id"]: c for c in config.checks()}
    assert "funding" not in got and got["schedule"]["name"] == "Timeline" and got["schedule"]["history"] == "schedule"   # only the keys given change
    assert got["environment"]["question"].startswith("Is the environmental") and config.override_problem() is None
    assert [c["id"] for c in config.checks(["environment", "scope-clarity"])] == ["scope-clarity", "environment"]


def test_a_bad_override_is_ignored_with_the_reason(tmp_path):
    (tmp_path / "plan_checks.json").write_text(json.dumps({"checks": [{"id": "new", "name": "X"}]}))      # no question or look_for
    assert len(config.checks()) == 6 and "question is missing" in config.override_problem()
    (tmp_path / "plan_checks.json").write_text("{not json")
    assert len(config.checks()) == 6 and config.override_problem()


# --- reading and finding ---------------------------------------------------------------------------------------------

def test_the_reader_takes_text_formats_and_refuses_the_rest():
    assert "Rehabilitation" in reader.read("plan.txt", PLAN.encode())
    assert "a,b" in reader.read("plan.csv", b"a,b\n1,2 and enough text to count as a plan\n")
    for name, content, msg in (("plan.xlsx", b"x" * 50, "unsupported file type"), ("plan.txt", b"", "empty"), ("plan.txt", b"  ", "no readable text")):
        with pytest.raises(ValueError, match=msg):
            reader.read(name, content)


def test_a_small_plan_is_read_whole_and_a_big_one_by_the_lines_that_mention_the_package():
    assert locate.locate(PLAN, PKG_ID, None).located_by == "whole plan"
    filler = "\n".join(f"OTHER-{i:04d}  Supply of item number {i}  Post  Request for Quotations  {i * 10}" for i in range(2000))
    big = PLAN.split("EODP")[0] + filler + "\nEODP-AF-ANB-W01   Rehabilitation of Old commercial Market zone   Post   Request for Bids   4,348,376\n" + filler
    assert len(big) > locate.WHOLE
    ex = locate.locate(big, PKG_ID, "Rehabilitation of Old commercial Market zone, AL-Ramadi")
    assert ex.located_by == "reference" and ex.rows == 1 and "4,348,376" in ex.text and len(ex.text) < 15_000
    assert "OTHER-1500" not in ex.text and "Bank's approval date" in ex.text                      # the general section is kept
    by_number = locate.locate(big, "P1/XX-YY-4343-CW-RFB", None) if False else None
    by_desc = locate.locate(big.replace("EODP-AF-ANB-W01", "W-01"), PKG_ID, "Rehabilitation of Old commercial Market zone, AL-Ramadi")
    assert by_desc.located_by == "description" and "4,348,376" in by_desc.text
    nothing = locate.locate(big, "P9/NO-SUCH-1-CW-RFB", "Quantum teleportation lab")
    assert nothing.located_by is None and nothing.rows == 0 and nothing.notes


def test_the_reference_number_finds_a_row_when_the_full_reference_is_written_differently():
    filler = "\n".join(f"Row {i} Supply of thing {i}" for i in range(4000))
    plan = filler + "\nActivity 458890 Resident works supervisor consultant\n" + filler
    ex = locate.locate(plan, "P181295/SB-HCC-458890-CS-CDS", "Resident Works Supervisor")
    assert ex.located_by == "reference number" and "Resident works supervisor" in ex.text


# --- extraction, history, judging ----------------------------------------------------------------------------------------

def _fields(**given):
    return {"fields": {k: {"value": v[0], "quote": v[1]} for k, v in given.items()}}


def test_a_value_without_its_words_in_the_plan_is_dropped_and_missing_facts_are_listed():
    reply = _fields(method=("Request for Bids", "Request for Bids"), category=("Works", "this quote is not in the plan"),
                    estimatedAmount=("4,348,376", "4,348,376"), noticeDate=("2027-01-10", "Notice 2027-01-10"))
    got = extract.extract(PLAN, T.norm(PLAN), "EODP-AF-ANB-W01", "x", lambda *a, **k: "Sure: " + json.dumps(reply))
    f = got["fields"]
    assert f["method"]["value"] == "Request for Bids" and f["estimatedAmount"]["value"] == 4348376.0
    assert f["category"]["value"] is None and got["dropped"] == ["category"]
    assert got["missing"] == ["category", "reviewType"]                                         # planned dates are present
    with pytest.raises(ValueError):
        extract.extract(PLAN, T.norm(PLAN), "r", "d", lambda *a, **k: "no json here")


def _ex(**given):
    f = {n: {"value": None, "quote": ""} for n in extract.FIELDS}
    f.update({k: {"value": v, "quote": ""} for k, v in given.items()})
    return f


def test_history_compares_the_planned_time_and_the_method_with_past_packages():
    facts = history.facts("CW", _ex(method="Request for Bids", noticeDate="2027-01-10", bidOpeningDate="2027-03-10",
                                    contractSignatureDate="2027-06-01"), BENCH, METHODS, "RFB")
    schedule = next(f["text"] for f in facts if f["kind"] == "schedule")
    methods = [f["text"] for f in facts if f["kind"] == "method"]
    assert [f["id"] for f in facts] == ["H1", "H2", "H3"]
    assert "142 days from 2027-01-10 to 2027-06-01" in schedule and "median 112 days" in schedule and "n=217" in schedule
    assert "Request for Bids" in methods[0] and "%" in methods[0]                              # how common the plan's method is
    assert "National Competitive Bidding took a median 80 days" in methods[1]                   # a clearly faster alternative, as /assess says
    out_of_order = history.facts("CW", _ex(noticeDate="2027-06-01", contractSignatureDate="2027-01-10"), BENCH, METHODS, "RFB")
    assert any("out of order" in f["text"] or "before its start" in f["text"] for f in out_of_order)
    few = history.facts("CW", _ex(noticeDate="2027-06-01"), BENCH, METHODS, "RFB")
    assert "fewer than two planned dates" in next(f["text"] for f in few if f["kind"] == "schedule")


CHECK = {"id": "cost-estimate", "name": "Cost estimate", "question": "Is there a current estimate?", "look_for": "an amount", "history": None}
SCHED = {"id": "schedule", "name": "Schedule", "question": "Realistic dates?", "look_for": "dates", "history": "schedule"}


def _judge(reply, check=CHECK, facts=()):
    raw = reply if isinstance(reply, str) else json.dumps(reply)
    return evaluate.judge(check, _ex(), PLAN, PLAN, T.norm(PLAN), list(facts), lambda *a, **k: raw)


def test_a_pass_needs_words_from_the_plan_and_unfound_quotes_are_dropped():
    ok = _judge({"result": "Pass", "reason": "An amount is given.", "quotes": ["4,348,376"]})
    assert ok["result"] == "Pass" and ok["evidence"] == [{"kind": "plan", "quote": "4,348,376", "page": None}]
    forged = _judge({"result": "Pass", "reason": "Fine.", "quotes": ["Estimated amount USD 9 million"]})
    assert forged["result"] == "Not checkable" and forged["evidence"] == [] and "not accepted as a pass" in forged["reason"]
    mixed = _judge({"result": "Flag", "reason": "Vague.", "quotes": ["Rehabilitation of Old commercial Market zone", "never written"]})
    assert mixed["result"] == "Flag" and len(mixed["evidence"]) == 1


def test_a_comparison_with_history_counts_as_evidence_and_unknown_facts_do_not():
    facts = [{"id": "H1", "kind": "schedule", "text": "142 days against a median of 112."}]
    ok = _judge({"result": "Pass", "reason": "In range.", "quotes": [], "facts": ["H1"]}, SCHED, facts)
    assert ok["result"] == "Pass" and ok["evidence"] == [{"kind": "history", "fact": "H1", "text": "142 days against a median of 112."}]
    assert _judge({"result": "Pass", "reason": "x", "quotes": [], "facts": ["H9"]}, SCHED, facts)["result"] == "Not checkable"


def test_an_unreadable_or_failing_answer_is_not_checkable_and_says_why():
    assert "could not be used" in _judge({"result": "Maybe", "reason": "hm"})["reason"]
    assert _judge("not json")["result"] == "Not checkable"
    def boom(*a, **k):
        raise RuntimeError("model server down")
    r = evaluate.judge(CHECK, _ex(), PLAN, PLAN, T.norm(PLAN), [], boom)
    assert r["result"] == "Not checkable" and "model server down" in r["reason"]


# --- the whole run -------------------------------------------------------------------------------------------------------

def _model(calls):
    """A stub model: facts for the extract prompt, a verdict for each check."""
    def complete(system, user, **kw):
        calls.append(user[:20])
        if user.startswith("CHECK:"):
            if "Cost estimate" in user:
                return json.dumps({"result": "Pass", "reason": "An amount is given.", "quotes": ["4,348,376"]})
            if "Schedule" in user:
                return json.dumps({"result": "Flag", "reason": "142 days is within range but steps are missing.", "quotes": [], "facts": ["H1"]})
            return json.dumps({"result": "Not checkable", "reason": "Not in the plan.", "quotes": []})
        return json.dumps(_fields(method=("Request for Bids", "Request for Bids"), estimatedAmount=("4348376", "4,348,376"),
                                  reviewType=("Post", "Post"), category=("Works", "Rehabilitation"),
                                  noticeDate=("2027-01-10", "Notice 2027-01-10"), contractSignatureDate=("2027-06-01", "Contract signature 2027-06-01")))
    return complete


@pytest.fixture
def world(monkeypatch):
    pkg = {"packageId": PKG_ID, "description": "Rehabilitation of Old commercial Market zone", "procGroup": "CW", "methodCode": "RFB",
           "comparables": [{"packageId": "P2/X-1-CW-RFB", "reason": "Comparable: same method.", "tenderToAwardDays": 120}]}
    monkeypatch.setattr(run.catalog, "get_package", lambda pid, similar, k: pkg if pid == PKG_ID else None)
    return SimpleNamespace(similar=None, bench=BENCH, options={"methods": METHODS})


def test_a_plan_is_checked_end_to_end(world):
    calls = []
    out = run.check_plan(PKG_ID, filename="plan.txt", content=PLAN.encode(), pasted=None, state=world, complete=_model(calls))
    assert out["plan"]["locatedBy"] == "whole plan" and out["plan"]["format"] == "txt" and out["missing"] == []
    assert [c["id"] for c in out["checks"]] == [c["id"] for c in config.checks()]
    by = {c["id"]: c for c in out["checks"]}
    assert by["cost-estimate"]["result"] == "Pass" and by["schedule"]["result"] == "Flag" and by["schedule"]["evidence"][0]["fact"] == "H1"
    assert out["summary"] == {"pass": 1, "flag": 1, "notCheckable": 4}
    assert out["extracted"]["estimatedAmount"] == {"value": 4348376.0, "quote": "4,348,376"}
    assert out["history"][0]["id"] == "H1" and out["comparables"][0]["packageId"] == "P2/X-1-CW-RFB"
    assert any("A review aid" in c for c in out["caveats"]) and len(calls) == 7                      # one extraction and six checks


def test_pasted_text_and_a_subset_of_checks(world):
    out = run.check_plan(PKG_ID, filename=None, content=None, pasted=PLAN, state=world, only=["cost-estimate"], complete=_model([]))
    assert out["plan"]["format"] == "text" and [c["id"] for c in out["checks"]] == ["cost-estimate"]


def test_a_long_plan_without_the_package_is_not_judged_and_costs_no_model_call(world):
    calls = []
    big = "\n".join(f"OTHER-{i:05d} Supply of thing {i}" for i in range(4000))
    out = run.check_plan(PKG_ID, filename="plan.txt", content=big.encode(), pasted=None, state=world, complete=_model(calls))
    assert calls == [] and out["plan"]["locatedBy"] is None
    assert {c["result"] for c in out["checks"]} == {"Not checkable"} and "no line for this package" in out["checks"][0]["reason"]
    assert out["missing"] == ["category", "method", "estimatedAmount", "reviewType", "plannedDates"]


def test_bad_requests_are_refused_clearly(world):
    with pytest.raises(ValueError, match="unknown checks"):
        run.check_plan(PKG_ID, filename=None, content=None, pasted=PLAN, state=world, only=["nope"], complete=_model([]))
    with pytest.raises(ValueError, match="send the plan"):
        run.check_plan(PKG_ID, filename=None, content=None, pasted="", state=world, complete=_model([]))
    assert run.check_plan("P0/NONE", filename=None, content=None, pasted=PLAN, state=world, complete=_model([])) is None


def test_no_language_model_is_a_503_not_a_crash(world, monkeypatch):
    monkeypatch.setattr(run.llm, "available", lambda *a, **k: False)
    with pytest.raises(run.NoModel):
        run.check_plan(PKG_ID, filename=None, content=None, pasted=PLAN, state=world)


# --- the real public plans, when they have been downloaded (see ~/prism-testdata/procurement-plans/SOURCES.md) -------------------------
REAL = Path(os.path.expanduser("~/prism-testdata/procurement-plans"))


@pytest.mark.skipif(not (REAL / "iraq-P155732-emergency-operation.txt").exists(), reason="the public plans are not downloaded")
def test_a_package_is_found_in_a_real_public_plan():
    text = (REAL / "iraq-P155732-emergency-operation.txt").read_text(errors="ignore")
    ex = locate.locate(text, "P155732/EODP-AF-ANB-W01", "Rehabilitation of Old commercial Market zone, AL-Ramadi")
    flat = " ".join(ex.text.split())                                   # the real table wraps a description over several lines
    assert ex.located_by in ("whole plan", "reference") and "IBRD / 87930" in flat and "Request for Bids" in flat and "Post" in flat


@pytest.mark.skipif(not (REAL / "malawi-luanar-aquafish.txt").exists(), reason="the public plans are not downloaded")
def test_a_package_is_found_by_its_description_in_a_3_megabyte_plan():
    text = (REAL / "malawi-luanar-aquafish.txt").read_text(errors="ignore")
    ex = locate.locate(text, "P1/MW-X-9-GO-RFQ", "Procurement of project management module to add to Sage ACCPAC ERP")
    assert ex.located_by == "description" and len(ex.text) < 20_000
