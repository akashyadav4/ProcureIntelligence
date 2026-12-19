"""Keeps a data pull from waiting on a source that is not answering.

A pull makes thousands of requests. When the source is down (a gateway answering 502 to every call, or a network that drops
them), asking again for every one of them takes hours and ends in the same error. Three limits stop that:

  retries         only errors that can clear are tried again (a 5xx, 429, a timeout, a dropped connection, an error page
                  instead of JSON); a 404 or another 4xx is final at once. The waits grow (2 s, 4 s ...) and a Retry-After is kept.
  circuit breaker after BREAKER requests in a row on the same route fail for good, the route is closed for the rest of the
                  run and every further request on it fails at once with Unavailable, naming the route.
  time budget     one client may use BUDGET seconds in all; after that every request fails with Unavailable.

All three read the environment, so a slow network can raise them without a code change:
  PROCINTEL_WB_ATTEMPTS (3)  PROCINTEL_WB_TIMEOUT_S (30, the read timeout; connecting is 10)  PROCINTEL_WB_BREAKER (3)
  PROCINTEL_WB_BUDGET_S (10800, three hours; 0 is no limit)
"""
from __future__ import annotations

import os
import random
import time
import urllib.parse

# Statuses that a later request may not get: the server or a gateway in front of it is busy or down.
TRANSIENT_STATUS = frozenset({408, 425, 429, 500, 502, 503, 504})
CONNECT_TIMEOUT = 10


class SourceError(RuntimeError):
    """A request that failed for good (it was refused, or it kept failing)."""


class Unavailable(SourceError):
    """The source is not answering: no more requests are made on this route (or at all, once the time budget is used)."""


def env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, "").strip() or default)
    except ValueError:
        return default


def route(url: str) -> str:
    """The part of a source that fails together: one indicator, or one API path. Not one document."""
    p = urllib.parse.urlsplit(url)
    parts = [x for x in p.path.split("/") if x]
    if "indicator" in parts:
        i = parts.index("indicator")
        return f"{p.netloc}/indicator/{parts[i + 1] if i + 1 < len(parts) else ''}"
    return f"{p.netloc}/{'/'.join(parts[:2])}"


def backoff(attempt: int, retry_after: float | None = None) -> float:
    """Seconds to wait after the attempt numbered `attempt` (from 0) failed: 2, 4, 8 ... with a little jitter."""
    wait = min(30.0, 2.0 * (2 ** attempt)) + random.random()
    return min(60.0, max(wait, retry_after or 0.0))


class Breaker:
    """Counts requests that failed for good, in a row, per route. A success on the route starts the count again."""

    def __init__(self, after: int | None = None):
        self.after = after if after is not None else env_int("PROCINTEL_WB_BREAKER", 3)
        self.failures: dict[str, int] = {}
        self.open: set[str] = set()

    def check(self, key: str) -> None:
        if key in self.open:
            raise Unavailable(f"{key} is not answering: stopped asking after {self.after} failed requests in a row")

    def failed(self, key: str) -> None:
        self.failures[key] = self.failures.get(key, 0) + 1
        if self.after > 0 and self.failures[key] >= self.after:
            self.open.add(key)

    def ok(self, key: str) -> None:
        self.failures.pop(key, None)


class Budget:
    """The seconds a client may spend in all, counted from its first request."""

    def __init__(self, seconds: int | None = None):
        self.seconds = seconds if seconds is not None else env_int("PROCINTEL_WB_BUDGET_S", 10800)
        self.started: float | None = None

    def left(self) -> float | None:
        if self.seconds <= 0 or self.started is None:
            return None
        return self.seconds - (time.monotonic() - self.started)

    def check(self) -> None:
        if self.started is None:
            self.started = time.monotonic()
        left = self.left()
        if left is not None and left <= 0:
            raise Unavailable(f"the time allowed for this pull ({self.seconds} s) is used")


# What a pull skipped without stopping (an indicator the source would not give). The refresh reads and clears it at the end of a run
# and shows it as warnings in its log.
_warnings: list[str] = []


def warn(text: str) -> None:
    if text not in _warnings:
        _warnings.append(text)


def take_warnings() -> list[str]:
    out = list(_warnings)
    _warnings.clear()
    return out
