"""EXTERNAL_LINKS result mode of the Databricks source, against a hand-made mock of the DOCUMENTED response shapes.
NOT tested against a live Databricks workspace (none was available)."""
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from procintel.datasource import DataSourceError
from procintel.datasource.databricks import DatabricksSource

STORE = "https://store.example.com/"


def _iso(delta):
    return (datetime.now(timezone.utc) + delta).strftime("%Y-%m-%dT%H:%M:%S.000Z")


class Mock:
    def __init__(self, chunks, inline_too_big=False, expire_first=None, fail_chunk=None, empty=False):
        self.chunks = chunks            # list of row lists
        self.inline_too_big = inline_too_big
        self.expire = set(expire_first or [])    # chunk indexes whose first link is refused as expired
        self.fail_chunk = fail_chunk
        self.empty = empty
        self.dispositions, self.api_auth, self.dl_auth, self.rerequests, self.dl_urls = [], [], [], [], []
        self.n = 0

    def link(self, i, with_next=True):
        self.n += 1
        e = {"chunk_index": i, "row_count": len(self.chunks[i]), "external_link": f"{STORE}c{i}?sig={self.n}",
             "expiration": _iso(timedelta(minutes=15))}
        if i + 1 < len(self.chunks):
            e["next_chunk_index"] = i + 1
            e["next_chunk_internal_link"] = f"/api/2.0/sql/statements/s1/result/chunks/{i + 1}"
        return e

    def handle(self, req: httpx.Request) -> httpx.Response:
        if req.url.host == "store.example.com":
            self.dl_auth.append("authorization" in req.headers)
            self.dl_urls.append(str(req.url))
            i = int(req.url.path[2:])
            if i == self.fail_chunk:
                return httpx.Response(500)
            if i in self.expire and f"sig=" in req.url.query.decode():
                self.expire.discard(i)
                return httpx.Response(403, text="expired")
            return httpx.Response(200, json=self.chunks[i])
        self.api_auth.append(req.headers.get("authorization"))
        p = req.url.path
        if p == "/api/2.0/sql/warehouses":
            return httpx.Response(200, json={"warehouses": [{"id": "w1", "state": "RUNNING"}]})
        if p.startswith("/api/2.0/sql/statements/s1/result/chunks/"):
            i = int(p.rsplit("/", 1)[1])
            self.rerequests.append(i)
            return httpx.Response(200, json={"external_links": [self.link(i)]})
        body = json.loads(req.content)
        self.dispositions.append(body["disposition"])
        assert body["format"] == "JSON_ARRAY"
        manifest = {"schema": {"columns": [{"name": "a"}, {"name": "b"}]}}
        if body["disposition"] == "INLINE":
            if self.inline_too_big:
                return httpx.Response(200, json={"statement_id": "s1", "status": {
                    "state": "FAILED", "error": {"message": "Result size exceeds the 25 MiB inline limit"}}})
            rows = [r for c in self.chunks for r in c]
            return httpx.Response(200, json={"statement_id": "s1", "status": {"state": "SUCCEEDED"}, "manifest": manifest,
                                             "result": {"data_array": rows}})
        result = {} if self.empty else {"external_links": [self.link(0)]}
        return httpx.Response(200, json={"statement_id": "s1", "status": {"state": "SUCCEEDED"}, "manifest": manifest,
                                         "result": result})


def make(mock, results):
    return DatabricksSource(host="https://w.example.com", schema="c.s", token="SECRET-TOKEN", warehouse="w1",
                            transport=httpx.MockTransport(mock.handle), results=results)


CH = [[[str(i), f"x{i}"] for i in range(0, 3)], [[str(i), None] for i in range(3, 6)], [["6", "x6"]]]


def test_multi_chunk_streams_in_order_without_auth_on_downloads():
    m = Mock(CH)
    src = make(m, "external")
    cols, batches = src.query_batches("SELECT 1")
    assert cols == ["a", "b"]
    got = [list(b) for b in batches]
    assert got == CH
    assert m.dl_auth == [False] * 3 and all(a == "Bearer SECRET-TOKEN" for a in m.api_auth)
    assert m.rerequests == [1, 2]            # followed next_chunk_internal_link
    assert set(m.dispositions) == {"EXTERNAL_LINKS"}
    assert len(src.query("SELECT 1")[1]) == 7


def test_batches_are_lazy_one_chunk_at_a_time():
    m = Mock(CH)
    _, batches = make(m, "external").query_batches("SELECT 1")
    next(batches)
    assert len(m.dl_urls) == 1               # later chunks not downloaded yet


def test_link_expiry_rerequests_the_chunk():
    m = Mock(CH, expire_first=[1])
    _, rows = make(m, "external").query("SELECT 1")
    assert len(rows) == 7
    assert m.rerequests.count(1) == 2        # once to follow, once to replace the expired link
    assert m.dl_auth == [False] * 4


def test_failure_in_middle_chunk_raises_clear_error_without_token_or_url():
    m = Mock(CH, fail_chunk=1)
    with pytest.raises(DataSourceError) as e:
        make(m, "external").query("SELECT 1")
    assert "chunk 1" in str(e.value) and "500" in str(e.value)
    assert "SECRET-TOKEN" not in str(e.value) and "store.example.com" not in str(e.value)


def test_failed_read_leaves_no_half_loaded_table():
    src = make(Mock(CH, fail_chunk=1), "external")
    src._columns = {"t": {"a": "INTEGER", "b": "VARCHAR"}}
    with pytest.raises(DataSourceError):
        src.read("t")
    assert src._con.execute("SELECT count(*) FROM information_schema.tables").fetchone()[0] == 0


def test_read_loads_and_casts_external_rows():
    src = make(Mock(CH), "external")
    src._columns = {"t": {"a": "INTEGER", "b": "VARCHAR"}}
    rel = src.read("t")
    assert rel.aggregate("count(*), sum(a)").fetchall() == [(7, 21)]
    assert rel.types[0] == "INTEGER"


def test_empty_result():
    m = Mock([], empty=True)
    cols, rows = make(m, "external").query("SELECT 1")
    assert cols == ["a", "b"] and rows == []


def test_auto_stays_inline_when_small():
    m = Mock(CH)
    assert len(make(m, "auto").query("SELECT 1")[1]) == 7
    assert m.dispositions == ["INLINE"] and m.dl_urls == []


def test_auto_falls_back_to_external_when_inline_refused_for_size():
    m = Mock(CH, inline_too_big=True)
    assert len(make(m, "auto").query("SELECT 1")[1]) == 7
    assert m.dispositions == ["INLINE", "EXTERNAL_LINKS"]


def test_inline_mode_does_not_fall_back():
    m = Mock(CH, inline_too_big=True)
    with pytest.raises(DataSourceError):
        make(m, "inline").query("SELECT 1")
    assert m.dispositions == ["INLINE"]


def test_unrelated_inline_failure_is_not_retried_as_external():
    m = Mock(CH)
    src = make(m, "auto")
    orig = m.handle
    m.handle = lambda r: (httpx.Response(200, json={"statement_id": "s1", "status": {"state": "FAILED", "error": {"message": "syntax error"}}})
                          if r.url.path == "/api/2.0/sql/statements" else orig(r))
    src._http = httpx.Client(transport=httpx.MockTransport(m.handle), headers={"Authorization": "Bearer SECRET-TOKEN"})
    with pytest.raises(DataSourceError, match="syntax error"):
        src.query("SELECT 1")


def test_bad_results_setting():
    with pytest.raises(DataSourceError, match="RESULTS"):
        make(Mock(CH), "nope")
