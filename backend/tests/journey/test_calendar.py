from datetime import date

import pytest

from procintel.journey import calendar as cal


def test_ten_business_days_from_a_friday_ends_on_new_years_day():
    assert cal.add_business_days(date(2026, 12, 18), 10) == date(2027, 1, 1)


def test_a_holiday_inside_the_period_pushes_the_end_by_a_day():
    assert cal.add_business_days(date(2026, 12, 18), 10, holidays=frozenset({date(2026, 12, 25)})) == date(2027, 1, 4)


def test_starting_on_a_saturday_day_one_is_monday():
    assert cal.add_business_days(date(2026, 12, 19), 1) == date(2026, 12, 21)


def test_zero_days_returns_the_start():
    assert cal.add_business_days(date(2026, 12, 19), 0) == date(2026, 12, 19)


def test_a_sunday_to_thursday_working_week_skips_friday_and_saturday():
    week = frozenset({6, 0, 1, 2, 3})
    assert cal.add_business_days(date(2026, 12, 17), 1, working_week=week) == date(2026, 12, 20)   # Thursday -> Sunday


def test_negative_days_raise():
    with pytest.raises(ValueError):
        cal.add_business_days(date(2026, 12, 18), -1)


def test_business_days_between_counts_days_after_the_first():
    assert cal.business_days_between(date(2026, 12, 18), date(2027, 1, 1)) == 10
    assert cal.business_days_between(date(2026, 12, 18), date(2026, 12, 18)) == 0


def test_is_business_day_false_on_weekend_and_holiday():
    assert not cal.is_business_day(date(2026, 12, 19))
    assert not cal.is_business_day(date(2026, 12, 25), holidays=frozenset({date(2026, 12, 25)}))
    assert cal.is_business_day(date(2026, 12, 21))
