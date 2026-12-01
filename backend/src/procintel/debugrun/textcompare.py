"""How close two extractions of the same document are: our text (from the PDF) against the World Bank's own text export.

Three measures, because they answer different questions:

    similarity        are the same words there, in the same order? (word-level, whitespace and case ignored); used on
                      the whole document, which works even when one text has no page breaks
    page_similarity   the same, page by page, to find where the two differ (only meaningful when both have pages)
    chunk_agreement   does the chunker cut the same passages from both? This is the one that matters for search and
                      citations: a passage counts as agreeing when the other text has a passage with the same anchor
                      (section and paragraph) whose words are nearly the same.
"""
from __future__ import annotations

import difflib
import re
from typing import Callable

_WORD = re.compile(r"\w+", re.UNICODE)
SAME_PASSAGE = 0.9   # word similarity at which two passages with the same anchor count as the same passage


def words(text: str) -> list[str]:
    return _WORD.findall(text.lower())


def similarity(a: str, b: str) -> float:
    """0..1: the share of words the two texts have in common, in order (difflib's ratio over word lists)."""
    wa, wb = words(a), words(b)
    if not wa and not wb:
        return 1.0
    return difflib.SequenceMatcher(None, wa, wb, autojunk=False).ratio()


def page_similarity(ours: list[str], bank: list[str],
                    on_page: Callable[[int, int], None] | None = None) -> tuple[list[float | None], float | None]:
    """(similarity of each page, overall similarity weighted by page length). A page present on one side only scores
    None; the overall figure counts it as 0, so missing pages lower it. `on_page(done, total)` is called before each
    page, so a caller can report progress or pause."""
    n = max(len(ours), len(bank))
    per_page: list[float | None] = []
    weighted = total = 0.0
    for i in range(n):
        if on_page:
            on_page(i + 1, n)
        a = ours[i] if i < len(ours) else None
        b = bank[i] if i < len(bank) else None
        score = similarity(a, b) if a is not None and b is not None else None
        per_page.append(None if score is None else round(score, 3))
        size = len(words(b if b is not None else a or ""))
        weighted += (score or 0.0) * size
        total += size
    return per_page, (round(weighted / total, 3) if total else None)


def chunk_agreement(ours: list[tuple[str, str]], bank: list[tuple[str, str]]) -> dict:
    """Compare two lists of (anchor, text) passages. Returns the share of the Bank-text passages that our text
    reproduces, and the anchors that only one side has."""
    by_anchor: dict[str, list[str]] = {}
    for anchor, text in ours:
        by_anchor.setdefault(anchor, []).append(text)
    matched = 0
    for anchor, text in bank:
        if any(similarity(text, t) >= SAME_PASSAGE for t in by_anchor.get(anchor, [])):
            matched += 1
    ours_anchors, bank_anchors = {a for a, _ in ours}, {a for a, _ in bank}
    return {
        "bank_passages": len(bank),
        "our_passages": len(ours),
        "agreeing": matched,
        "agreement": round(matched / len(bank), 3) if bank else None,
        "only_in_ours": sorted(ours_anchors - bank_anchors)[:50],
        "only_in_bank": sorted(bank_anchors - ours_anchors)[:50],
    }
