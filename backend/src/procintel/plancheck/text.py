"""Small text helpers shared by the plan check: matching a quote against the plan, finding its page, reading the model's JSON."""
from __future__ import annotations

import json
import re

QUOTES = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "})


def norm(s: str) -> str:
    """Whitespace collapsed, case and typographic quotes and dashes folded, so a quote still matches text a PDF reflowed."""
    return re.sub(r"\s+", " ", s.translate(QUOTES)).strip().lower()


def contains(plan_norm: str, quote: str) -> bool:
    q = norm(quote)
    return len(q) >= 3 and q in plan_norm


def page_of(text: str, quote: str) -> int | None:
    """The page a quote is on, from the [page n] markers the reader puts in a multi-page PDF; None when there are none or it is not found verbatim."""
    i = text.find(quote)
    if i < 0:
        return None
    j = text.rfind("[page ", 0, i)
    m = re.match(r"\[page (\d+)\]", text[j:j + 16]) if j >= 0 else None
    return int(m.group(1)) if m else None


def json_object(raw: str) -> dict:
    """The first JSON object in a model's reply. ValueError when there is none or it does not parse."""
    m = re.search(r"\{.*\}", raw, re.S)
    if not m:
        raise ValueError("the model did not answer with JSON")
    try:
        out = json.loads(m.group(0))
    except json.JSONDecodeError as e:
        raise ValueError("the model's JSON could not be read") from e
    if not isinstance(out, dict):
        raise ValueError("the model's JSON is not an object")
    return out
