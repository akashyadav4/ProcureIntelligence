"""Business Days: official working days of the Borrower, excluding its public holidays (Procurement Regulations, glossary).

The default is Monday to Friday with no holidays; callers pass the Borrower's own week and holidays and say so on the page.
"""
from __future__ import annotations

from datetime import date, timedelta

WEEK = frozenset({0, 1, 2, 3, 4})   # date.weekday(): Monday is 0
NO_HOLIDAYS: frozenset[date] = frozenset()


def is_business_day(d: date, holidays: frozenset[date] = NO_HOLIDAYS, working_week: frozenset[int] = WEEK) -> bool:
    return d.weekday() in working_week and d not in holidays


def add_business_days(start: date, n: int, holidays: frozenset[date] = NO_HOLIDAYS, working_week: frozenset[int] = WEEK) -> date:
    """The date n Business Days after `start`: day 1 is the first working day after it."""
    if n < 0:
        raise ValueError("n must not be negative")
    d, left = start, n
    while left:
        d += timedelta(days=1)
        if is_business_day(d, holidays, working_week):
            left -= 1
    return d


def business_days_between(a: date, b: date, holidays: frozenset[date] = NO_HOLIDAYS, working_week: frozenset[int] = WEEK) -> int:
    """Business Days after `a` up to and including `b` (0 when b is not after a)."""
    count, d = 0, a
    while d < b:
        d += timedelta(days=1)
        if is_business_day(d, holidays, working_week):
            count += 1
    return count
