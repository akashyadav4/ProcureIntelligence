"""World Bank API client.

Endpoints and field names here were checked against live responses on 2026-10-23:
  projects      https://search.worldbank.org/api/v2/projects      (rows, os, fl, id, countrycode_exact ...)
  procnotices   https://search.worldbank.org/api/v2/procnotices   (rows, os, notice_type, project_id ...)
  documents     https://search.worldbank.org/api/v3/wds           (rows, os, docty_exact, projectid, fl ...)
  indicators    https://api.worldbank.org/v2/country/<iso3>/indicator/<code>  (CPIA: IQ.CPA.*)

Replacements found 2026-10-25: the Major Contract Awards Socrata endpoint
(finances.worldbank.org/resource/kdui-wcs3.json) now returns an HTML page; contract awards come from the Finances One
data catalog instead (procintel.ingestion.contract_awards). The old WGI codes (GE.EST, CC.EST) return "indicator not found"; the
current codes are GOV_WGI_<x>.EST (procintel.ingestion.wgi).

A request that keeps failing does not hold a pull up: see procintel.ingestion.source_guard (retries, a route closed after repeated
failures, a time budget) and procintel.ingestion.indicator_table (an indicator that cannot be fetched is skipped, its old rows kept).
Checked 2026-12-19: api.worldbank.org answered 502 (a Cloudflare error page) in 0.2 s to every IQ.CPA.*, GOV_WGI_* and PA.NUS.FCRF
request while other indicators and search.worldbank.org answered normally.
"""
from __future__ import annotations

import hashlib
import json
import time
from typing import Any, Iterator

import requests

from procintel.core import blob, paths
from procintel.ingestion import source_guard as guard
from procintel.jobs import progress

SEARCH = "https://search.worldbank.org/api"
INDICATORS = "https://api.worldbank.org/v2"
CACHE_DIR = paths.HTTP_CACHE   # where the cache is in the data folder (local storage)
CACHE_PREFIX = "cache/http"    # its key prefix in procintel.core.blob (data folder or object storage)
UA = "procintel-prototype/0.1 (research)"

# the most one request may take in all, retries and waits included
CALL_BUDGET = 150

ICR_TYPE = "Implementation Completion and Results Report"


class WBClient:
    def __init__(self, cache: bool = True, pause: float = 0.2, timeout: int | None = None, fresh_listings: bool = False,
                 attempts: int | None = None, breaker: guard.Breaker | None = None, budget: guard.Budget | None = None):
        """fresh_listings: re-fetch project / notice / document listings (they change as projects progress) while
        still caching document texts, which do not change once published. Used by procintel.ingestion.refresh.
        timeout, attempts, breaker and budget default to the environment (see procintel.ingestion.source_guard): a request that
        keeps failing is given up, a route that keeps failing is closed, and one client may not run for ever.
        problems: what went wrong without stopping the pull (a saved copy used in place of a fresh answer)."""
        self.cache = cache
        self.fresh_listings = fresh_listings
        self.pause = pause
        self.timeout = timeout if timeout is not None else guard.env_int("PROCINTEL_WB_TIMEOUT_S", 30)
        self.attempts = max(1, attempts if attempts is not None else guard.env_int("PROCINTEL_WB_ATTEMPTS", 3))
        self.breaker = breaker or guard.Breaker()
        self.budget = budget or guard.Budget()
        self.problems: list[str] = []
        self.s = requests.Session()
        self.s.headers["User-Agent"] = UA

    # -- low level -----------------------------------------------------
    def _get(self, url: str, params: dict[str, Any] | None = None, text: bool = False, fresh: bool = False) -> Any:
        key = hashlib.sha256((url + json.dumps(params or {}, sort_keys=True)).encode()).hexdigest()[:32]
        blob_key = f"{CACHE_PREFIX}/{key}" + (".txt" if text else ".json")
        cached = blob.store().get(blob_key) if self.cache else None

        def saved() -> Any:
            raw = cached.decode()
            return raw if text else json.loads(raw)
        if cached is not None and not fresh:
            return saved()
        where = guard.route(url)

        def give_up(error: guard.SourceError) -> Any:
            """A saved copy is better than no answer when the source cannot be reached; else the error."""
            if cached is None:
                raise error
            note = f"{where}: {error}; the saved copy was used"
            if note not in self.problems:
                self.problems.append(note)
            progress.note(f"{where} not answering: using the saved copy")
            return saved()
        try:
            self.breaker.check(where)
            self.budget.check()
        except guard.Unavailable as e:
            return give_up(e)
        started, last = time.monotonic(), "no answer"
        for attempt in range(self.attempts):
            retry_after = None
            try:
                r = self.s.get(url, params=params, timeout=(guard.CONNECT_TIMEOUT, self.timeout))
                if r.status_code in guard.TRANSIENT_STATUS:
                    last = f"HTTP {r.status_code}"
                    retry_after = _retry_after(r)
                else:
                    r.raise_for_status()   # any other 4xx: the request itself is refused, trying again cannot help
                    body = r.text if text else r.json()
                    if self.cache:
                        blob.store().put(blob_key, (body if text else json.dumps(body)).encode())
                    self.breaker.ok(where)
                    progress.note(None)   # a good request clears the note of a failed one
                    time.sleep(self.pause)
                    return body
            except requests.HTTPError as e:
                raise guard.SourceError(f"{where}: HTTP {e.response.status_code} for {url} {params or ''}".strip()) from e
            except (requests.Timeout, requests.ConnectionError, requests.exceptions.ChunkedEncodingError, ValueError) as e:
                last = type(e).__name__   # ValueError: an error page where JSON was expected
            except requests.RequestException as e:
                raise guard.SourceError(f"{where}: {type(e).__name__} for {url}") from e
            wait = guard.backoff(attempt, retry_after)
            left = self.budget.left()
            if attempt + 1 >= self.attempts or (left is not None and left <= wait) or time.monotonic() - started + wait > CALL_BUDGET:
                break
            progress.note(f"retrying {where} (attempt {attempt + 1} of {self.attempts} failed: {last})")
            time.sleep(wait)
        self.breaker.failed(where)
        return give_up(guard.SourceError(f"{where} did not answer ({last}) after {attempt + 1} tries: {url} {params or ''}".strip()))

    # -- projects ------------------------------------------------------
    def projects(self, rows: int = 100, offset: int = 0, **filters: Any) -> tuple[int, list[dict]]:
        d = self._get(f"{SEARCH}/v2/projects", {"format": "json", "rows": rows, "os": offset, **filters}, fresh=self.fresh_listings)
        return int(d["total"]), list(d.get("projects", {}).values())

    def iter_projects(self, limit: int, page: int = 100, **filters: Any) -> Iterator[dict]:
        got = 0
        while got < limit:
            total, batch = self.projects(rows=min(page, limit - got), offset=got, **filters)
            if not batch:
                return
            yield from batch
            got += len(batch)
            if got >= total:
                return

    # -- procurement notices ------------------------------------------
    def notices(self, rows: int = 100, offset: int = 0, **filters: Any) -> tuple[int, list[dict]]:
        d = self._get(f"{SEARCH}/v2/procnotices", {"format": "json", "rows": rows, "os": offset, **filters}, fresh=self.fresh_listings)
        return int(d["total"]), list(d.get("procnotices", []))

    def iter_notices(self, limit: int, page: int = 100, **filters: Any) -> Iterator[dict]:
        got = 0
        while got < limit:
            total, batch = self.notices(rows=min(page, limit - got), offset=got, **filters)
            if not batch:
                return
            yield from batch
            got += len(batch)
            if got >= total:
                return

    # -- documents (WDS) ----------------------------------------------
    def documents(self, rows: int = 50, offset: int = 0, **filters: Any) -> tuple[int, list[dict]]:
        params = {
            "format": "json", "rows": rows, "os": offset,
            "fl": "id,docty,docdt,projectid,display_title,pdfurl,txturl,count",
            **filters,
        }
        d = self._get(f"{SEARCH}/v3/wds", params, fresh=self.fresh_listings)
        docs = [v for k, v in d.get("documents", {}).items() if k != "facets"]
        return int(d["total"]), docs

    def iter_documents(self, limit: int, page: int = 50, **filters: Any) -> Iterator[dict]:
        got = 0
        while got < limit:
            total, batch = self.documents(rows=min(page, limit - got), offset=got, **filters)
            if not batch:
                return
            yield from batch
            got += len(batch)
            if got >= total:
                return

    def document_text(self, txturl: str) -> str:
        return self._get(txturl, text=True)

    # -- indicators ----------------------------------------------------
    def indicator(self, iso3: str, code: str, per_page: int = 60) -> list[dict]:
        d = self._get(f"{INDICATORS}/country/{iso3}/indicator/{code}", {"format": "json", "per_page": per_page})
        if not isinstance(d, list) or len(d) < 2 or d[1] is None:
            return []  # API returns a [ {message: ...} ] list on a bad code/country
        return d[1]


def _retry_after(r: requests.Response) -> float | None:
    """The seconds a server asks us to wait (Retry-After as a number), else None."""
    try:
        return float(r.headers.get("Retry-After", ""))
    except ValueError:
        return None
