"""The metrics endpoint (api/metrics.py, GET /v1/metrics): counted per route template, never per id; admin or a scraper token."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from procintel.api import metrics
from procintel.api.app import create_app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "off")             # everyone is an admin: the role checks are tested below with sign-in on
    metrics.clear()
    return TestClient(create_app())


def test_requests_are_counted_by_route_template_with_status_and_latency(client):
    for _ in range(3):
        assert client.get("/v1/health").status_code == 200
    assert client.get("/v1/packages/P1/NOPE-1").status_code in (404, 500, 200)         # whatever it answers, it is one route template
    snap = client.get("/v1/metrics").json()
    health = next(r for r in snap["routes"] if r["route"] == "/v1/health")
    assert health["count"] == 3 and health["status"] == {"2xx": 3} and health["p50Seconds"] is not None
    assert all("P1" not in r["route"] for r in snap["routes"])                         # never the id
    assert any(r["route"] == "/v1/packages/{package_id}" for r in snap["routes"])
    assert not any(r["route"] == "/v1/metrics" for r in snap["routes"])                # reading the metrics does not count itself
    assert snap["inFlight"] == 0 and snap["release"] and snap["rssMb"] > 0 and "hits" in snap["viewsCache"]


def test_the_prometheus_format_has_histogram_lines(client):
    client.get("/v1/health")
    text = client.get("/v1/metrics", params={"format": "prometheus"})
    assert text.headers["content-type"].startswith("text/plain")
    body = text.text
    assert 'procintel_request_seconds_count{method="GET",route="/v1/health"} 1' in body
    assert 'procintel_request_seconds_bucket{method="GET",route="/v1/health",le="+Inf"} 1' in body
    assert "procintel_up 1" in body and "procintel_rss_megabytes" in body


def test_the_quantile_estimate_is_the_bucket_bound_and_none_without_data():
    assert metrics._quantile([0] * 11, 0, 0.5) is None
    buckets = [0] * 11
    buckets[2] = 10                                                                    # ten requests between 0.1 and 0.25 s
    assert metrics._quantile(buckets, 10, 0.95) == metrics.BUCKETS[2]
    buckets[10] = 1                                                                    # one slower than the last bucket
    assert metrics._quantile(buckets, 11, 1.0) is None


def test_who_may_read_it(monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "local")
    monkeypatch.setenv("PROCINTEL_API_TOKEN", "p" * 32)                                # a planner-level token
    monkeypatch.setenv("PROCINTEL_METRICS_TOKEN", "m" * 32)
    c = TestClient(create_app())
    assert c.get("/v1/metrics").status_code == 401                                      # nobody
    assert c.get("/v1/metrics", headers={"Authorization": "Bearer " + "p" * 32}).status_code == 403   # a planner is not an admin
    assert c.get("/v1/metrics", headers={"Authorization": "Bearer " + "m" * 32}).status_code == 200   # the scraper's token
    assert c.get("/v1/projects", headers={"Authorization": "Bearer " + "m" * 32}).status_code == 401  # and it opens nothing else
    monkeypatch.setenv("PROCINTEL_METRICS_TOKEN", "short")
    assert c.get("/v1/metrics", headers={"Authorization": "Bearer short"}).status_code == 401         # too short: ignored
