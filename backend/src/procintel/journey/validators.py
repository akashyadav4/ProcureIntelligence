"""Input types shared by the journey's request bodies."""
from __future__ import annotations

import re
from datetime import date
from typing import Annotated

from pydantic import AfterValidator

_ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _check_date(value: str) -> str:
    if not _ISO.match(value):
        raise ValueError("use a date written YYYY-MM-DD")
    date.fromisoformat(value)   # ValueError for a day that does not exist, such as 2026-02-30
    return value


Iso = Annotated[str, AfterValidator(_check_date)]
