"""A World Bank source that is down must slow a pull by seconds, not hours (checked live 2026-12-19: api.worldbank.org answered 502 to every
CPIA, WGI and exchange-rate request in 0.2 s, and the client used to try each one four times for every country)."""
import duckdb
import pytest
import requests

from procintel.ingestion import indicator_table, source_guard as guard, wb_client
from procintel.ingestion.wb_client import WBClient

INDICATOR = "https://api.worldbank.org/v2/country/KEN/indicator/IQ.CPA.TRAN.XQ"


class Reply:
    def __init__(self, status=200, body=None, headers=None, bad_json=False):
        self.status_code, self._body, self.headers, self.bad_json = status, body, headers or {}, bad_json
        self.text = "<html>5xx Error Page</html>" if bad_json else str(body)

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(response=self)

    def json(self):
        if self.bad_json:
            raise ValueError("not json")
        return self._body


class Session:
    """Answers from a list, one per request; an exception in the list is raised."""
    def __init__(self, *answers):
        self.answers, self.calls, self.headers = list(answers), [], {}

    def get(self, url, params=None, timeout=None):
        self.calls.append((url, timeout))
        a = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(a, Exception):
            raise a
        return a


class Memory:
    def __init__(self):
        self.d = {}

    def get(self, k):
        return self.d.get(k)

    def put(self, k, v):
        self.d[k] = v


@pytest.fixture(autouse=True)
def quiet(monkeypatch):
    sleeps = []
    monkeypatch.setattr(wb_client.time, "sleep", sleeps.append)
    monkeypatch.setattr(guard.random, "random", lambda: 0.0)
    store = Memory()
    monkeypatch.setattr(wb_client.blob, "store", lambda: store)
    guard.take_warnings()
    return sleeps


def client(*answers, **kw):
    c = WBClient(**kw)
    c.s = Session(*answers)
    return c


def test_a_refused_request_is_not_tried_again(quiet):
    c = client(Reply(404, {}))
    with pytest.raises(guard.SourceError, match="404"):
        c.indicator("KEN", "NOPE")
    assert len(c.s.calls) == 1 and quiet == []   # one request, no waiting


def test_a_server_error_is_tried_again_with_growing_waits_then_given_up(quiet):
    c = client(Reply(502, None, bad_json=True))
    with pytest.raises(guard.SourceError, match="did not answer"):
        c.indicator("KEN", "IQ.CPA.TRAN.XQ")
    assert len(c.s.calls) == 3 and quiet == [2.0, 4.0]


def test_a_request_that_works_on_the_second_try_returns_its_answer(quiet):
    c = client(Reply(503, {}), Reply(200, [{"page": 1}, [{"date": "2020", "value": 1.5}]]))
    assert c.indicator("KEN", "X") == [{"date": "2020", "value": 1.5}]
    assert len(c.s.calls) == 2


def test_an_error_page_in_place_of_json_counts_as_a_failure_to_retry(quiet):
    c = client(Reply(200, None, bad_json=True), Reply(200, [{}, []]))
    assert c.indicator("KEN", "X") == []
    assert len(c.s.calls) == 2


def test_a_timeout_is_tried_again_and_reads_are_limited_to_the_configured_seconds(quiet, monkeypatch):
    monkeypatch.setenv("PROCINTEL_WB_TIMEOUT_S", "12")
    c = client(requests.ConnectTimeout("slow"), Reply(200, [{}, []]))
    c.indicator("KEN", "X")
    assert c.s.calls[0][1] == (10, 12)


def test_retry_after_is_kept(quiet):
    c = client(Reply(429, {}, {"Retry-After": "20"}), Reply(200, [{}, []]))
    c.indicator("KEN", "X")
    assert quiet[0] == 20.0


def test_an_indicator_that_keeps_failing_is_closed_after_three_requests_in_a_row(quiet):
    c = client(Reply(502, None, bad_json=True))
    for country in ("KEN", "UGA", "ETH"):
        with pytest.raises(guard.SourceError):
            c.indicator(country, "IQ.CPA.TRAN.XQ")
    n = len(c.s.calls)
    with pytest.raises(guard.Unavailable, match="IQ.CPA.TRAN.XQ"):
        c.indicator("GHA", "IQ.CPA.TRAN.XQ")
    assert len(c.s.calls) == n   # the fourth country was not even asked
    c.s.answers = [Reply(200, [{}, [{"date": "2020", "value": 1.0}]])]
    assert c.indicator("GHA", "SP.POP.TOTL")   # another indicator is not affected


def test_a_success_starts_the_count_again(quiet):
    down, up = Reply(502, None, bad_json=True), Reply(200, [{}, [{"date": "2020", "value": 1.0}]])
    c = client(down, cache=False)
    for _ in range(2):
        with pytest.raises(guard.SourceError):
            c.indicator("KEN", "X")
    c.s.answers = [up]
    c.indicator("KEN", "X")
    c.s.answers = [down]
    for _ in range(2):   # two more failures after the success: still short of three in a row
        with pytest.raises(guard.SourceError):
            c.indicator("KEN", "X")
    assert "api.worldbank.org/indicator/X" not in c.breaker.open


def test_the_saved_copy_is_used_when_the_source_cannot_be_reached(quiet):
    ok = Reply(200, {"total": "1", "projects": {"P1": {"id": "P1"}}})
    c = client(ok, Reply(502, None, bad_json=True), fresh_listings=True)
    assert c.projects()[0] == 1                      # fetched and saved
    assert c.projects()[1] == [{"id": "P1"}]         # the source fails: the saved copy answers
    assert c.problems and "saved copy" in c.problems[0]


def test_the_time_budget_stops_a_pull(quiet, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(guard.time, "monotonic", lambda: now[0])
    monkeypatch.setattr(wb_client.time, "monotonic", lambda: now[0])
    c = client(Reply(200, [{}, []]), budget=guard.Budget(60))
    c.indicator("KEN", "X")
    now[0] += 61
    with pytest.raises(guard.Unavailable, match="time allowed"):
        c.indicator("UGA", "X")


def test_one_request_does_not_wait_longer_than_its_budget(quiet, monkeypatch):
    c = client(Reply(502, None, bad_json=True), attempts=6)
    monkeypatch.setattr(wb_client, "CALL_BUDGET", 5)
    with pytest.raises(guard.SourceError):
        c.indicator("KEN", "X")
    assert len(c.s.calls) < 6   # the 8 s wait after the third try would pass the 5 s a request may take


# -- the tables built from indicators -----------------------------------------------------------------------------

class FakeIndicators:
    def __init__(self, down=()):
        self.down, self.asked = set(down), []

    def indicator(self, cc, code, per_page=80):
        self.asked.append((cc, code))
        if code in self.down:
            if sum(1 for _, c in self.asked if c == code) > 3:
                raise guard.Unavailable(f"{code} is not answering")
            raise guard.SourceError("502")
        return [{"date": "2022", "value": 1.0}]


def test_an_indicator_that_is_down_is_skipped_and_the_rest_are_fetched():
    c = FakeIndicators(down={"BAD"})
    rows, skipped = indicator_table.fetch(c, ["KE", "UG", "ET", "GH", "TZ"], {"BAD": "bad", "OK": "ok"})
    assert set(skipped) == {"bad"} and {r["indicator"] for r in rows} == {"ok"} and len(rows) == 5
    assert len([a for a in c.asked if a[1] == "BAD"]) == 4   # skipped for the countries after the closure
    assert any("bad (BAD) skipped" in w for w in guard.take_warnings())


def test_replacing_a_table_keeps_the_old_rows_of_a_skipped_indicator(tmp_path):
    con = duckdb.connect(str(tmp_path / "t.duckdb"))
    con.execute("CREATE TABLE cpia (country_code VARCHAR, year INTEGER, indicator VARCHAR, value DOUBLE)")
    con.execute("INSERT INTO cpia VALUES ('KE', 2020, 'bad', 3.5), ('KE', 2020, 'ok', 1.0)")
    rows = [{"country_code": "KE", "year": 2022, "indicator": "ok", "value": 2.0}]
    assert indicator_table.replace(con, "cpia", rows, {"bad": "down"}) == 2
    assert sorted(con.execute("SELECT indicator, year FROM cpia").fetchall()) == [("bad", 2020), ("ok", 2022)]


def test_a_pull_that_got_nothing_leaves_the_table_as_it_was(tmp_path):
    con = duckdb.connect(str(tmp_path / "t.duckdb"))
    con.execute("CREATE TABLE wgi (country_code VARCHAR, year INTEGER, indicator VARCHAR, value DOUBLE)")
    con.execute("INSERT INTO wgi VALUES ('KE', 2020, 'rule_of_law', -0.4)")
    assert indicator_table.replace(con, "wgi", [], {"rule_of_law": "down"}) == 1
    assert con.execute("SELECT count(*) FROM wgi").fetchone()[0] == 1


def test_with_nothing_skipped_the_table_is_replaced_as_before(tmp_path):
    con = duckdb.connect(str(tmp_path / "t.duckdb"))
    assert indicator_table.replace(con, "wgi", [{"country_code": "KE", "year": 2022, "indicator": "a", "value": 1.0}], {}) == 1
