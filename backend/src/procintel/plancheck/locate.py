"""In a big plan, the part that is about one package. Real plans run to hundreds of rows (3.5 million characters of text in one we
tried), far more than a model reads, and their tables come out of the PDF as loose lines. So: the general section at the top (dates,
thresholds, plan period) always, and the lines around where the package shows up, found by its activity reference, then by the
number inside it, then by how many words of its description a stretch of lines shares. A plan small enough to read whole is sent whole.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

WHOLE = 30_000          # a plan up to this many characters goes to the model whole
GENERAL = 5_000         # the top of a long plan: approval and revision dates, period, thresholds
BEFORE, AFTER = 3, 14   # lines around a hit that belong to its row
ROW_CHARS = 9_000       # at most this much row text
MAX_HITS = 4
OVERLAP = 0.6           # share of the description's words a stretch of lines must hold
STOP = {"the", "and", "for", "of", "to", "in", "on", "a", "an", "with", "from", "services", "service", "works", "supply", "provision"}


@dataclass
class Excerpt:
    text: str                                   # what the model reads
    located_by: str | None                      # whole plan | reference | reference number | description | None
    rows: int = 0                               # stretches of lines found
    notes: list[str] = field(default_factory=list)


def activity_ref(package_id: str) -> str:
    """P181295/SB-HCC-458890-CS-CDS -> SB-HCC-458890-CS-CDS (the part STEP calls the activity reference)."""
    return package_id.split("/", 1)[1] if "/" in package_id else package_id


def _words(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", s.lower()) if len(w) > 3 and w not in STOP}


def _merge(spans: list[tuple[int, int]]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for a, b in sorted(spans):
        if out and a <= out[-1][1] + 1:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return out


def _hits(lines: list[str], package_id: str, description: str | None) -> tuple[list[int], str | None]:
    ref = activity_ref(package_id).lower()
    low = [l.lower() for l in lines]
    if (found := [i for i, l in enumerate(low) if ref in l]):
        return found, "reference"
    number = max(re.findall(r"\d{4,}", ref), key=len, default=None)
    if number and (found := [i for i, l in enumerate(low) if re.search(rf"(?<!\d){number}(?!\d)", l)]):
        return found, "reference number"
    want = _words(description or "")
    if len(want) >= 3:
        sets = [_words(l) for l in lines]
        scored = []
        for i in range(len(lines)):
            window = set().union(*sets[i:i + 3])
            if (s := len(want & window) / len(want)) >= OVERLAP:
                scored.append((s, i))
        if scored:
            return [i for _, i in sorted(scored, reverse=True)[:MAX_HITS]], "description"
    return [], None


def locate(text: str, package_id: str, description: str | None = None) -> Excerpt:
    if len(text) <= WHOLE:
        return Excerpt(text, "whole plan")
    lines = text.splitlines()
    hits, how = _hits(lines, package_id, description)
    general = text[:GENERAL]
    if not hits:
        return Excerpt(general, None, 0, [f"no line of the plan mentions {activity_ref(package_id)}, its number or enough of its description"])
    spans = _merge([(max(0, i - BEFORE), min(len(lines) - 1, i + AFTER)) for i in hits[:MAX_HITS * 3]])
    rows, used = [], 0
    for a, b in spans[:MAX_HITS]:
        chunk = "\n".join(lines[a:b + 1])[:ROW_CHARS - used]
        rows.append(chunk)
        used += len(chunk)
        if used >= ROW_CHARS:
            break
    body = general + "\n\n--- lines of the plan that mention this package ---\n" + "\n...\n".join(rows)
    return Excerpt(body, how, len(rows), [])
