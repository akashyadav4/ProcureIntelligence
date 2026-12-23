"""Business Days: official working days of the Borrower, excluding its public holidays (Procurement Regulations, glossary).

The weekend follows the borrower country unless the specialist chooses another; callers pass the Borrower's holidays and say on the page what was counted.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

WEEK = frozenset({0, 1, 2, 3, 4})   # date.weekday(): Monday is 0
NO_HOLIDAYS: frozenset[date] = frozenset()

# weekend code -> (working days, how the working week is said)
WEEKENDS = {"sat-sun": (WEEK, "Monday to Friday"), "fri-sat": (frozenset({6, 0, 1, 2, 3}), "Sunday to Thursday"),
            "thu-fri": (frozenset({5, 6, 0, 1, 2}), "Saturday to Wednesday"), "fri": (frozenset({5, 6, 0, 1, 2, 3}), "Saturday to Thursday"),
            "sat": (frozenset({6, 0, 1, 2, 3, 4}), "Sunday to Friday")}
# Borrower countries whose weekend is not Saturday and Sunday; a country not listed here gets Saturday and Sunday, and the specialist can choose another
_OTHER_WEEKENDS = {"fri-sat": ("algeria", "bahrain", "bangladesh", "egypt", "iraq", "jordan", "kuwait", "libya", "maldives", "oman", "qatar", "saudi arabia",
                               "sudan", "syria", "syrian", "west bank", "gaza", "yemen", "israel"),
                   "thu-fri": ("afghanistan", "iran")}


def weekend_for(country: str | None) -> str:
    """The weekend code of a borrower country, by any of the forms its name takes."""
    name = (country or "").lower()
    if "south sudan" in name:
        return "sat-sun"
    return next((code for code, names in _OTHER_WEEKENDS.items() if any(re.search(rf"\b{n}\b", name) for n in names)), "sat-sun")


def week(weekend: str | None) -> frozenset[int]:
    return WEEKENDS[weekend or "sat-sun"][0]


def describe(record: dict) -> str:
    """What was counted as a Business Day for a record with `weekend` and `holidays`, in words."""
    n = len(record.get("holidays") or [])
    said = f"without the {n} public holiday{'s' if n != 1 else ''} you entered." if n else "with no public holidays entered."
    return f"Business Days: {WEEKENDS[record.get('weekend') or 'sat-sun'][1]}, {said}"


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
