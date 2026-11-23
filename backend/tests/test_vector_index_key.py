"""PROCINTEL_VECTOR_API_KEY: every Qdrant call carries the `api-key` header, and the key never leaks.

Real-Qdrant run (skipped unless both env vars are set):
  docker run -d --name qdrant-key-test -p 16333:6333 -e QDRANT__SERVICE__API_KEY=testkey123 qdrant/qdrant:v1.19.2
  PROCINTEL_TEST_QDRANT=http://127.0.0.1:16333 PROCINTEL_TEST_QDRANT_KEY=testkey123 \
    PYTHONPATH=src .venv/bin/python -m pytest -q -p no:cacheprovider tests/test_vector_index_key.py
  docker rm -f qdrant-key-test
"""
import os

import numpy as np
import pytest
import requests

from procintel.core import vector_index as vi

KEY = "s3cr3t-key-value"


class Resp:
    ok = True

    def __init__(self, body=None):
        self.body = body or {"result": {"count": 2, "points": [{"payload": {"key": "a"}}]}}

    def json(self):
        return self.body

    def raise_for_status(self):
        pass


class FakeDB:
    def execute(self, *a):
        return self

    def fetchall(self):
        return [("a", [1.0, 0.0]), ("b", [0.0, 1.0])]

    def close(self):
        pass


def _record(monkeypatch):
    calls = []

    def fake(method):
        def f(u, **kw):
            calls.append((method, u, kw.get("headers")))
            return Resp()
        return f

    for m in ("get", "post", "put", "delete", "patch", "head", "request", "Session"):
        if m != "request" and m != "Session":
            monkeypatch.setattr(requests, m, fake(m))
    # anything that reaches the HTTP layer any other way (requests.request / Session) must fail the test
    monkeypatch.setattr(requests, "request", lambda *a, **k: (_ for _ in ()).throw(AssertionError("bypass")))
    monkeypatch.setattr(requests, "Session", lambda *a, **k: (_ for _ in ()).throw(AssertionError("bypass")))
    return calls


def _exercise(monkeypatch):
    monkeypatch.setenv("PROCINTEL_VECTOR_URL", "http://q:6333")
    monkeypatch.setattr(vi.db, "connect", lambda **k: FakeDB())
    monkeypatch.setattr(vi.embed, "dim", lambda: 2)
    monkeypatch.setattr(vi.embed, "model_name", lambda: "m")
    vi.sync("chunks")
    ix = vi.QdrantIndex("chunks", ["a", "b"])
    ix.count()
    ix.ranking(np.ones(2), np.ones(2, bool), 1)
    vi.open_index("chunks", ["a", "b"], lambda: None)


def test_header_on_every_call_with_key(monkeypatch):
    calls = _record(monkeypatch)
    monkeypatch.setenv("PROCINTEL_VECTOR_API_KEY", KEY)
    _exercise(monkeypatch)
    assert {c[0] for c in calls} >= {"delete", "put", "post"} and len(calls) >= 6
    assert all(c[2] == {"api-key": KEY} for c in calls), calls


def test_no_header_without_key(monkeypatch):
    calls = _record(monkeypatch)
    monkeypatch.delenv("PROCINTEL_VECTOR_API_KEY", raising=False)
    _exercise(monkeypatch)
    assert calls and all(not c[2] for c in calls)


def test_source_has_no_direct_requests_calls():
    src = open(vi.__file__).read()
    import re
    assert not re.search(r"requests\.(get|post|put|delete|patch|head|request|Session)\b", src)
    assert src.count("getattr(requests") == 1  # the one door


def test_key_not_in_error_text(monkeypatch):
    monkeypatch.setenv("PROCINTEL_VECTOR_URL", "http://q:6333")
    monkeypatch.setenv("PROCINTEL_VECTOR_API_KEY", KEY)

    def boom(u, **kw):
        raise requests.ConnectionError(f"failed {u} headers={kw.get('headers')}")

    monkeypatch.setattr(requests, "post", boom)
    with pytest.raises(requests.ConnectionError) as e:
        vi.request("POST", "/x", json={})
    assert KEY not in str(e.value) and "***" in str(e.value)


REAL, REAL_KEY = os.environ.get("PROCINTEL_TEST_QDRANT"), os.environ.get("PROCINTEL_TEST_QDRANT_KEY")


@pytest.mark.skipif(not (REAL and REAL_KEY), reason="set PROCINTEL_TEST_QDRANT and PROCINTEL_TEST_QDRANT_KEY")
def test_real_qdrant_refuses_without_key_and_works_with_it(monkeypatch):
    monkeypatch.setenv("PROCINTEL_VECTOR_URL", REAL)
    monkeypatch.setenv("PROCINTEL_VECTOR_PREFIX", "keytest_")
    monkeypatch.setattr(vi.db, "connect", lambda **k: FakeDB())
    monkeypatch.setattr(vi.embed, "dim", lambda: 2)
    monkeypatch.setattr(vi.embed, "model_name", lambda: "m")
    # without the key: refused
    monkeypatch.delenv("PROCINTEL_VECTOR_API_KEY", raising=False)
    assert vi.request("GET", "/collections", timeout=10).status_code in (401, 403)
    with pytest.raises(requests.HTTPError):
        vi.sync("chunks")
    assert vi.QdrantIndex("chunks", ["a", "b"]).count() == -1
    # wrong key: refused
    monkeypatch.setenv("PROCINTEL_VECTOR_API_KEY", "wrong")
    assert vi.request("GET", "/collections", timeout=10).status_code in (401, 403)
    # right key: normal operations
    monkeypatch.setenv("PROCINTEL_VECTOR_API_KEY", REAL_KEY)
    try:
        assert vi.sync("chunks") == 2
        ix = vi.open_index("chunks", ["a", "b"], lambda: None)
        assert ix is not None and ix.count() == 2
        assert ix.ranking(np.array([1.0, 0.0]), np.ones(2, bool), 2) == [0, 1]
        assert ix.ranking(np.array([0.0, 1.0]), np.array([True, True]), 1) == [1]
    finally:
        assert vi.request("DELETE", f"/collections/{vi.collection('chunks')}", timeout=30).ok
