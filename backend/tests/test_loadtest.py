"""Offline tests for scripts/loadtest.py (a fake API through httpx.MockTransport)."""
import importlib.util
import json
import random
import sys
from pathlib import Path

import httpx
import pytest

_spec = importlib.util.spec_from_file_location("loadtest", Path(__file__).resolve().parent.parent / "scripts" / "loadtest.py")
lt = importlib.util.module_from_spec(_spec)
sys.modules["loadtest"] = lt
_spec.loader.exec_module(lt)


def test_percentile_known_data():
    data = [1, 2, 3, 4, 5]
    assert lt.percentile(data, 0) == 1
    assert lt.percentile(data, 50) == 3
    assert lt.percentile(data, 100) == 5
    assert lt.percentile(data, 25) == 2
    assert lt.percentile([10, 20], 50) == 15
    assert lt.percentile(list(range(1, 101)), 95) == pytest.approx(95.05)


def test_percentile_empty_and_single():
    assert lt.percentile([], 95) is None
    assert lt.percentile([7.5], 99) == 7.5


def test_summarize():
    s = lt.summarize([(1.0, None), (2.0, None), (3.0, "500"), (4.0, "ReadTimeout")], elapsed=2.0)
    assert s["count"] == 4 and s["error_count"] == 2 and s["error_rate"] == 0.5
    assert s["errors"] == {"500": 1, "ReadTimeout": 1}
    assert (s["min"], s["max"], s["p50"]) == (1.0, 4.0, 2.5)
    assert s["throughput"] == 2.0


def test_summarize_empty_and_one():
    e = lt.summarize([], 5.0)
    assert e["count"] == 0 and e["p95"] is None and e["error_rate"] is None and e["throughput"] == 0
    o = lt.summarize([(0.3, None)], 1.0)
    assert o["p50"] == o["p99"] == o["min"] == o["max"] == 0.3


def test_parse_asserts():
    t = lt.parse_asserts("reads:p95=2.0, ask:p95=30,error-rate=0.01")
    assert [(x.scope, x.metric, x.limit) for x in t] == [("reads", "p95", 2.0), ("ask", "p95", 30.0), (None, "error-rate", 0.01)]
    assert lt.parse_asserts("") == []
    # endpoint labels contain spaces and slashes; the last colon splits the scope
    t = lt.parse_asserts("GET /v1/projects:p99=1")
    assert t[0].scope == "GET /v1/projects"
    for bad in ("p95", "reads:p42=1", "reads:p95=fast"):
        with pytest.raises(ValueError):
            lt.parse_asserts(bad)


def test_check_thresholds():
    rep = {"overall": lt.summarize([(1.0, None), (3.0, "500")], 1),
           "groups": {"reads": lt.summarize([(1.0, None)], 1)}, "endpoints": {}}
    assert lt.check_thresholds(rep, lt.parse_asserts("reads:p95=2")) == []
    assert lt.check_thresholds(rep, lt.parse_asserts("reads:p95=0.5"))
    assert lt.check_thresholds(rep, lt.parse_asserts("error-rate=0.01"))
    assert lt.check_thresholds(rep, lt.parse_asserts("ask:p95=30")) == ["ask:p95=30: no data to check"]


def test_scenario_weights():
    assert lt.scenario_weights("mixed") == [("reads", 70), ("timeline", 10), ("ask", 15), ("plan-check", 5)]
    assert lt.scenario_weights("ask") == [("ask", 1)]
    with pytest.raises(ValueError):
        lt.scenario_weights("nope")
    rng = random.Random(1)
    picks = [lt.pick_group(rng, lt.scenario_weights("mixed")) for _ in range(4000)]
    assert 0.65 < picks.count("reads") / 4000 < 0.75
    assert 0.12 < picks.count("ask") / 4000 < 0.18


def fake_api(state):
    def handler(req: httpx.Request) -> httpx.Response:
        path = req.url.path
        state.setdefault("calls", []).append((req.method, path))
        if req.headers.get("authorization") != "Bearer tok":
            return httpx.Response(401, json={"error": "no"})
        if path == "/v1/projects":
            return httpx.Response(200, json={"projects": [{"projectId": "P1"}, {"projectId": "P2"}]})
        if path.startswith("/v1/monitoring/projects/"):
            return httpx.Response(200, json={"packageList": [{"packageId": "P1/ABC-1"}]})
        if path == "/v1/dashboard":
            return httpx.Response(429, json={})
        if path == "/v1/timeline-predictions":
            return httpx.Response(500, json={})
        if path.startswith("/v1/packages/P1/ABC-1"):  # slash kept in the path
            return httpx.Response(200, json={})
        if path == "/v1/projects/P1" or path == "/v1/projects/P2":
            return httpx.Response(200, json={})
        raise httpx.ConnectError("boom")
    return handler


def test_run_counts_and_classifies():
    state = {}
    cfg = lt.Config(base_url="http://x", token="tok", scenario="reads", users=3, duration=0.4, think=0.01, seed=3)
    import asyncio
    rep = asyncio.run(lt.run_load(cfg, httpx.MockTransport(fake_api(state))))
    ep = rep["endpoints"]
    assert ep["GET /v1/dashboard"]["errors"] == {"429": ep["GET /v1/dashboard"]["count"]}
    assert ep["GET /v1/projects/{id}"]["error_count"] == 0
    assert ep["GET /v1/packages/{id}"]["error_count"] == 0
    assert ("GET", "/v1/packages/P1/ABC-1") in state["calls"]
    assert rep["overall"]["count"] == sum(e["count"] for e in ep.values()) > 5
    assert rep["groups"]["reads"]["count"] == rep["overall"]["count"]


def test_run_survives_exceptions_and_timeouts():
    import asyncio

    def handler(req):
        if req.url.path == "/v1/timeline-predictions":
            raise httpx.ReadTimeout("slow")
        return httpx.Response(401, json={})

    cfg = lt.Config(base_url="http://x", token="tok", scenario="timeline", users=2, duration=0.2, think=0.01)
    rep = asyncio.run(lt.run_load(cfg, httpx.MockTransport(handler)))
    s = rep["endpoints"]["POST /v1/timeline-predictions"]
    assert s["errors"] == {"ReadTimeout": s["count"]} and s["count"] > 0


def test_main_exit_codes_and_output(tmp_path, capsys, monkeypatch):
    monkeypatch.setenv("LOADTEST_TOKEN", "tok")
    out = tmp_path / "r.json"
    base = ["--base-url", "http://x", "--scenario", "reads", "--users", "2", "--duration", "0.3",
            "--think", "0.01", "--out", str(out)]
    t = httpx.MockTransport(fake_api({}))
    # dashboard answers 429, so the overall error rate is above 0 -> broken
    assert lt.main(base + ["--assert", "error-rate=0"], t) == 1
    data = json.loads(out.read_text())
    assert data["assertions"]["broken"] and "tok" not in out.read_text()
    assert "THRESHOLD BROKEN" in capsys.readouterr().out
    assert lt.main(base + ["--assert", "error-rate=1,reads:p95=30"], t) == 0
    assert lt.main(base + ["--assert", "bogus"], t) == 2


def test_setup_failure_is_exit_2(monkeypatch):
    monkeypatch.setenv("LOADTEST_TOKEN", "wrong")
    t = httpx.MockTransport(fake_api({}))
    assert lt.main(["--base-url", "http://x", "--duration", "0.1"], t) == 2


def test_plan_check_sends_multipart_form():
    import asyncio
    seen = {}

    def handler(req):
        if req.url.path == "/v1/projects":
            return httpx.Response(200, json={"projects": [{"projectId": "P1"}]})
        if req.url.path.startswith("/v1/monitoring/"):
            return httpx.Response(200, json={"packageList": [{"packageId": "P1/ABC-1"}]})
        seen["ct"] = req.headers["content-type"]
        seen["body"] = req.content.decode()
        return httpx.Response(200, json={})

    cfg = lt.Config(base_url="http://x", token="t", scenario="plan-check", users=1, duration=0.1)
    asyncio.run(lt.run_load(cfg, httpx.MockTransport(handler)))
    assert seen["ct"].startswith("multipart/form-data") and 'name="text"' in seen["body"]
