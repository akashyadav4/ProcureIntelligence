"""One code per selection method, however it is written: plans, notices and PPSDs mix 'RFB' and 'Request for Bids'. The names are in rules/methods.json."""
from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache

from procintel.journey.rulepack import RULES_DIR


def _plain(text: str) -> str:
    letters = unicodedata.normalize("NFKD", re.sub(r"\([^)]*\)", " ", text.lower()))
    return "".join(re.findall(r"[a-z0-9]+", letters))


@lru_cache(maxsize=1)
def _codes() -> dict[str, str]:
    names = {k: v for k, v in json.loads((RULES_DIR / "methods.json").read_text()).items() if k != "note"}
    return {_plain(name): code for code, others in names.items() for name in (code, *others)}


def known() -> set[str]:
    """Every code in the list."""
    return set(_codes().values())


def code(written: str | None) -> str | None:
    """The method's code; a method not in the list comes back as written, in capitals; None when nothing is written."""
    if not (written or "").strip():
        return None
    return _codes().get(_plain(written), written.strip().upper())
