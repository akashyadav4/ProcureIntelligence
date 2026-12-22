"""Step 4: a bidding document's fixed clauses beside the Bank's Standard Procurement Document it was made from.

The Instructions to Bidders, the Fraud and Corruption section and the General Conditions of a standard document are not for the borrower to rewrite; what is specific to a contract goes
in the data sheet and the special conditions. So each paragraph of those parts is compared word for word with the standard document whose words the file shares most (rules/standards.json,
made by standards_build). No model is called. What a file's layout adds is not a difference: clause numbers, headings, running headers, page numbers, words broken by the PDF.

PRISM shows the differences; whether one is acceptable is for the specialist and the Bank.
"""
from __future__ import annotations

import json
import re
import unicodedata
from bisect import bisect_left, bisect_right
from collections import Counter
from difflib import SequenceMatcher
from functools import lru_cache
from pathlib import Path

NAMES = {"ITB": "Instructions to Bidders", "FC": "Fraud and Corruption", "GCC": "General Conditions"}
GRAM = 8             # words in a row that tell one place of a document from another
SHARED = 0.35        # with fewer of a standard's word groups than this, the file was not made from it
FOUND = 0.3          # with fewer of a part's words than this, the part is not there
GONE = 0.7           # a paragraph with this share of its words absent, and nothing in their place, is missing
TURNS = {"not", "no", "nor", "or", "and", "non", "only", "unless", "except", "without", "all", "any", "may", "shall", "must"}   # small words that change what a sentence says
_WORD = re.compile(r"[^\W_]+")
_STANDARDS = Path(__file__).parent / "rules" / "standards.json"


@lru_cache(maxsize=1)
def held() -> list[dict]:
    """The standard documents, each clause with its paragraphs' text."""
    data = json.loads(_STANDARDS.read_text())
    texts = data["texts"]
    return [s | {"notes": [texts[i] for i in s["notes"]], "parts": {p: {"titles": x["titles"], "clauses": [c | {"paras": [texts[i] for i in c["paras"]]} for c in x["clauses"]]} for p, x in s["parts"].items()}}
            for s in data["standards"]]


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", text))


class _Words:
    """A text as words to compare, each with its place in the text."""

    def __init__(self, text: str):
        self.text = text
        spans = [(m[0].lower(), m.start(), m.end()) for m in _WORD.finditer(text)]
        self.words = [w for w, _, _ in spans]
        self.starts = [a for _, a, _ in spans]
        self.ends = [b for _, _, b in spans]

    def shown(self, i: int, upto: int) -> str:
        """The word with what stands around it, up to the next word."""
        start = self.starts[i]
        while start > 0 and self.text[start - 1] in "(“\"‘[$€£":
            start -= 1
        if i + 1 < min(upto, len(self.words)):
            return self.text[start:self.starts[i + 1]].rstrip("(“\"‘[$€£")
        return self.text[start:self.ends[i] + len(re.match(r"[^\w\s]*", self.text[self.ends[i]:])[0])] + " "


def _without_running_lines(pages: list[str]) -> list[str]:
    """Drops the headers and footers: a line, its numbers aside, at the top or bottom of many pages."""
    def bare(line: str) -> str:
        return re.sub(r"[\W\d_]+", "", line).lower()
    edges = [[i for i in (*range(min(3, len(ls))), *range(max(3, len(ls) - 3), len(ls)))] for ls in (p.split("\n") for p in pages)]
    count = Counter(k for p, at in zip(pages, edges) for k in {bare(p.split("\n")[i]) for i in at} if k)
    return ["\n".join(line for i, line in enumerate(p.split("\n")) if not (i in at and (count[bare(line)] >= 5 or re.fullmatch(r"\W*\d{1,3}\W*", line)))) for p, at in zip(pages, edges)]


def _grams(words: list[str], n: int) -> list[tuple]:
    return list(zip(*(words[k:] for k in range(n))))


@lru_cache(maxsize=64)
def _grams_of(key: str, text: str) -> frozenset:
    return frozenset(_grams([w.lower() for w in _WORD.findall(text)], GRAM))


def _whole(standard: dict) -> str:
    return _norm(" ".join(t for p in standard["parts"].values() for c in p["clauses"] for t in c["paras"]))


def _increasing(pairs: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """The longest run of pairs that go forward in both texts; the pairs come in order of the first."""
    tails, at, back = [], [], []
    for k, (_, j) in enumerate(pairs):
        n = bisect_left(tails, j)
        back.append(at[n - 1] if n else None)
        if n == len(tails):
            tails.append(j), at.append(k)
        else:
            tails[n], at[n] = j, k
    out, k = [], at[-1] if at else None
    while k is not None:
        out.append(pairs[k])
        k = back[k]
    return out[::-1]


def _anchors(a: list[str], b: list[str], n: int) -> list[tuple[int, int]]:
    """Where a group of n words stands once in each text."""
    def once(words):
        grams = _grams(words, n)
        count = Counter(grams)
        return {g: i for i, g in enumerate(grams) if count[g] == 1}
    left, right = once(a), once(b)
    return _increasing([(i, right[g]) for g, i in left.items() if g in right])


def _match(a: list[str], b: list[str], n: int = GRAM) -> dict[int, int]:
    """Which word of a is which word of b: first by groups of words that stand once in both, then word by word between them."""
    if not a or not b:
        return {}
    pairs = _anchors(a, b, n) if len(a) * len(b) > 3600 else []
    if not pairs:
        if n > 2 and len(a) * len(b) > 3600:
            return _match(a, b, n // 2)
        if len(a) * len(b) > 4_000_000:
            return {}
        return {m.a + k: m.b + k for m in SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks() for k in range(m.size)}
    out: dict[int, int] = {}
    done_a = done_b = 0
    for i, j in [*pairs, (len(a), len(b))]:
        if i > done_a or j > done_b:
            if i >= done_a and j >= done_b:
                out |= {done_a + x: done_b + y for x, y in _match(a[done_a:i], b[done_b:j], max(2, n // 2)).items()}
            elif i < len(a):
                continue   # overlaps the group before it
        if i < len(a):
            for k in range(n):
                out[i + k] = j + k
            done_a, done_b = i + n, j + n
    return out


def _window(part: list[str], doc: list[str], after: int) -> tuple[int, int]:
    """Where the part stands in the document, from the word `after` on. A section can stand twice (the fraud section is repeated as an appendix): the first is taken."""
    places: dict[tuple, int] = {}
    for j, g in enumerate(_grams(doc[after:], GRAM), after):
        places.setdefault(g, j)
    grams = _grams(part, GRAM)
    count = Counter(grams)
    pairs = _increasing([(i, places[g]) for i, g in enumerate(grams) if count[g] == 1 and g in places])
    while len(pairs) > 2 and pairs[1][1] - pairs[0][1] > 3 * (pairs[1][0] - pairs[0][0]) + 600:   # a sentence quoted elsewhere, far from the rest
        pairs.pop(0)
    while len(pairs) > 2 and pairs[-1][1] - pairs[-2][1] > 3 * (pairs[-1][0] - pairs[-2][0]) + 600:
        pairs.pop()
    if not pairs:
        return after, after
    tail = len(part) - pairs[-1][0]
    return max(after, pairs[0][1] - pairs[0][0] - 20), min(len(doc), pairs[-1][1] + tail + 20)


def _is_number(doc: _Words, j: int) -> bool:
    """A clause number or the letter of a list: 1.1, 12., (a), iv), b."""
    word, before, after = doc.words[j], doc.text[max(0, doc.starts[j] - 1):doc.starts[j]], doc.text[doc.ends[j]:doc.ends[j] + 2]
    if word.isdigit():
        return len(word) <= 3 and (after[:1] == "." or before == ".")
    return len(word) <= 4 and (after[:1] == ")" and (before == "(" or bool(re.fullmatch(r"[a-z]|[ivx]+", word))) or after == ". " and bool(re.fullmatch(r"[a-z]|[ivx]+", word)))


def _joined(words) -> str:
    return "".join(words)


def _drop_phrases(doc: _Words, js: list[int], phrases: list[str]) -> list[int]:
    """Without the phrases, each given as its letters only: a PDF can break a word anywhere."""
    for phrase in phrases:
        ends, text = [], ""
        for j in js:
            text += doc.words[j]
            ends.append(len(text))
        at = text.find(phrase)
        while at >= 0 and at not in (0, *ends):
            at = text.find(phrase, at + 1)
        if at >= 0 and at + len(phrase) in ends:
            js = js[:ends.index(at) + 1 if at else 0] + js[ends.index(at + len(phrase)) + 1:]
    return js


def _drop_notes(doc: _Words, js: list[int], notes: list[list[str]]) -> list[int]:
    """Without the standard's own footnotes. A word changed in one stays, and is shown."""
    for note in notes:
        if len(js) >= 5:
            same = _match([doc.words[j] for j in js], note)
            if len(same) >= 0.7 * min(len(note), len(js)):   # the whole footnote, or the rest of one that began on the page before
                whole = _joined(note)
                first, last = min(same), max(same)
                js = [j for k, j in enumerate(js) if not (k in same or first - 1 <= k <= last + 2 and (doc.words[j] in whole or doc.words[j].isdigit()))]
    return js


def _drop_section_names(doc: _Words, js: list[int], vocabulary: set[str]) -> list[int]:
    """Without the names of sections ("Section VIII - Conditions of Contract 58"), which running headers and the list in ITB 6 hold; editions word them differently."""
    out, k = [], 0
    while k < len(js):
        if doc.words[js[k]] == "section" and k + 1 == len(js):   # its number is already taken for a clause number
            break
        if doc.words[js[k]] == "section" and (doc.words[js[k + 1]].isdigit() or re.fullmatch(r"[ivx]+", doc.words[js[k + 1]]) or doc.words[js[k + 1]] in vocabulary):
            k += 2
            while k < len(js) and doc.words[js[k]] != "section" and (doc.words[js[k]] in vocabulary or doc.words[js[k]].isdigit()):
                k += 1
        else:
            out.append(js[k])
            k += 1
    return out


def _in_margin(words: list[str], headings: list[str]) -> bool:
    """Whether the words are pieces of the headings near them, in their order: headings are printed in the margin, between the lines of the text. "or" or "not" alone never is: it can
    turn a clause around."""
    k = 0
    words = [w for w in words if not w.isdigit()]
    for w in words:
        at = next((n for n in range(k, len(headings)) if headings[n] == w or len(w) >= 5 and headings[n].startswith(w)), None)
        if at is None:
            if len(w) > 2:
                return False
        else:
            k = at + 1
    return any(w not in TURNS for w in words)


def _compare_part(part: str, content: dict, notes: list[str], doc: _Words, page_of, after: int) -> tuple[dict, list[dict], int]:
    paras = [(c, _Words(_norm(t))) for c in content["clauses"] for t in c["paras"]]
    paras = [(c, w) for c, w in paras if w.words]
    words = [w for _, p in paras for w in p.words]
    offsets, at = [], 0
    for _, p in paras:
        offsets.append(at)
        at += len(p.words)
    low, high = _window(words, doc.words, after)
    match = {i: low + j for i, j in _match(words, doc.words[low:high]).items()}
    for k, (_, p) in enumerate(paras):   # a few small words in common are not the paragraph
        there = [i for i in range(offsets[k], offsets[k] + len(p.words)) if i in match]
        if there and len(p.words) >= 8 and len(there) < 0.35 * len(p.words):
            for i in there:
                del match[i]
    summary = {"part": part, "name": NAMES[part], "clauses": len(content["clauses"]), "found": len(match) >= FOUND * len(words)}
    if not summary["found"]:
        return summary | {"same": 0}, [], after
    headings = [[w.lower() for t in [c["heading"], *c.get("side", [])] for w in _WORD.findall(_norm(t))] for c in content["clauses"]]
    names = [_joined(w.lower() for w in _WORD.findall(_norm(c["heading"]))) for c in content["clauses"]]
    letters = lambda text: _joined(w.lower() for w in _WORD.findall(_norm(text)))
    known = sorted((letters(re.sub(r"^(?:[A-Z]|\d+(?:\.\d+)*)\.?\s", "", _norm(t))) for t in content["titles"] if len(letters(t)) > 6), key=len, reverse=True)
    noted = [[w.lower() for w in _WORD.findall(_norm(t))] for t in notes]
    vocabulary = {w.lower() for t in [*content["titles"], *NAMES.values(), "Bid Data Sheet Special Conditions of Contract Particular ITB BDS GCC SCC"] for w in _WORD.findall(_norm(t))}
    place = {id(c): k for k, c in enumerate(content["clauses"])}

    def para_at(i: int) -> int:
        return bisect_right(offsets, i) - 1

    def versions(js: list[int], i: int, lost: list[int]) -> list[list[int]]:
        """The document's words near word i of the standard, with less and less of what its layout adds. The last is what is shown as added."""
        near = place[id(paras[para_at(min(i, len(words) - 1))][0])]
        around = headings[max(0, near - 1):near + 3]
        plain = [j for j in js if not _is_number(doc, j)]
        text = _drop_section_names(doc, _drop_phrases(doc, _drop_notes(doc, plain, noted), known), vocabulary)
        no_heading = _drop_phrases(doc, text, names[max(0, near - 1):near + 3])
        in_text = [[j for j in no_heading if doc.words[j] not in h] for h in around]
        last = no_heading
        rest = _joined(doc.words[j] for j in last)
        left = [doc.words[j] for j in last if not doc.words[j].isdigit()]
        if not (TURNS - {"and"}) & set(left) and set(left) - TURNS and any(not Counter(left) - Counter(h) for h in around):   # lines of one heading, taken by the PDF in another order
            last = []
        if _in_margin([doc.words[j] for j in last], [w for h in around for w in h]) or len(rest) > 8 and len(last) > 1 and any(rest in k for k in known) or all(doc.words[j].isdigit() for j in last) or rest in ("general", "a", "o"):
            last = []
        return [js, plain, text, no_heading, *(in_text if lost else []), last]   # a word of a heading may be left out only to find the lost words beside it

    def end_after(j: int) -> int:
        """Where the part ends after its last known word: at the next section or appendix, or with the page, since a section starts on a new one."""
        page, k = page_of(j), j + 1
        while k < len(doc.words) and page_of(k) == page and not re.match(r"(?:section [ivx]+|part \d|part [ivx]+|appendix|attachment)\b", " ".join(doc.words[k:k + 2])):
            k += 1
        return k

    gone: set[int] = set()
    put: dict[int, list[int]] = {}      # the paragraph, and the document's words that stand in it and not in the standard
    ordered = sorted(match)
    for left, right in zip([-1, *ordered], [*ordered, len(words)]):
        js = list(range(match[left] + 1, match[right] if right < len(words) else end_after(match[left]))) if left >= 0 else []
        lost = list(range(left + 1, right))
        if not lost and not js:
            continue
        options = versions(js, left + 1, lost)
        wanted = _joined(words[i] for i in lost)
        numbers = _joined(doc.words[j] for j in js)
        if wanted.isdigit() and numbers.isdigit() and (numbers.startswith(wanted) or numbers.endswith(wanted)):   # "4 1. 27. 2": a broken number and the clause number after it
            continue
        if any(wanted == re.sub(r"(?<=[a-z])\d{1,2}$", "", _joined(doc.words[j] for j in o)) or wanted == _joined(doc.words[j] for j in o) for o in options):   # "inspect3": a footnote's number
            continue
        clean = options[-1]
        if lost and not clean and any(words[i].isdigit() for i in lost):   # a number in the text ("ITB 22.1") is not the number of a clause
            clean = [j for j in js if doc.words[j].isdigit()]
        gone.update(lost)
        if clean:
            put.setdefault(para_at(lost[0] if lost else max(left, 0)), []).extend(clean)

    differences = []
    for k, (clause, p) in enumerate(paras):
        span = range(offsets[k], offsets[k] + len(p.words))
        lost, extra = [i for i in span if i in gone], put.get(k, [])
        if not lost and not extra:
            continue
        there = sorted({*(match[i] for i in span if i in match), *extra})
        missing = not extra and len(lost) >= GONE * len(p.words)
        standard = _segments([(i in gone, p.shown(i - offsets[k], len(p.words))) for i in span])
        document = [] if missing else _segments([(j in set(extra), doc.shown(j, len(doc.words))) for j in there])
        differences.append({"part": part, "clause": clause["n"], "heading": clause["heading"], "kind": "missing" if missing else "changed" if lost else "added",
                            "page": page_of(there[0]) if there else None, "standard": standard, "document": document})
    changed = {d["clause"] for d in differences}
    return summary | {"same": len(content["clauses"]) - len(changed)}, differences, match[ordered[-1]] + 1


def _segments(marked: list[tuple[bool, str]]) -> list[list[str]]:
    """[["both" | "only", text]]: neighbours with the same mark together."""
    out: list[list[str]] = []
    for only, text in marked:
        mark = "only" if only else "both"
        if out and out[-1][0] == mark:
            out[-1][1] += text
        else:
            out.append([mark, text])
    return out


def _kind(standard: dict) -> str:
    title = standard["title"].lower()
    what = next((w for w in ("small works", "works", "non-consulting", "goods") if w in title), title)
    return what + (" proposals" if "proposals" in title else "") + (" shelf" if "off-the-shelf" in title and "two-envelope" in title else "")


def _public(standard: dict) -> dict:
    return {k: standard[k] for k in ("title", "edition", "url")}


def compare(pages: list[str], standards: list[dict] | None = None) -> dict:
    """{"standard": the one the document shares most words with, "later": the editions after it for the same procurement, "parts", "differences", "summary": what the check R-46 needs}.
    No standard when none is close."""
    standards = held() if standards is None else standards
    texts, starts, at = [], [], 0
    for page in _without_running_lines(pages):
        text = _norm(re.sub(r"(?<=\w)-\s*\n\s*(?=[a-z])", "", page)).strip() + " "
        starts.append(at)
        texts.append(text)
        at += len(text)
    doc = _Words("".join(texts))
    here = set(_grams(doc.words, GRAM))

    def shared(s: dict) -> float:
        grams = _grams_of(s["id"], _whole(s))
        return len(grams & here) / max(1, len(grams))
    best_share, _, best = max(((shared(s), s["edition"], s) for s in standards), key=lambda x: x[:2])
    if best_share < SHARED:
        return {"standard": None, "later": [], "parts": [], "differences": [], "summary": {"standard": None, "edition": None, "laterEditions": [], "clauses": [], "count": 0, "partsNotFound": []}}
    parts, differences, after = [], [], 0
    for part, content in best["parts"].items():
        summary, found, after = _compare_part(part, content, best.get("notes", []), doc, lambda j: bisect_right(starts, doc.starts[j]), after)
        parts.append(summary)
        differences += found
    later = list({s["edition"]: _public(s) for s in sorted(standards, key=lambda s: s["edition"]) if _kind(s) == _kind(best) and s["edition"] > best["edition"]}.values())
    summary = {"standard": best["title"], "edition": best["edition"], "laterEditions": [s["edition"] for s in later], "count": len(differences),
               "clauses": list(dict.fromkeys(d["part"] if d["part"] == "FC" else f"{d['part']} {d['clause']}" for d in differences)), "partsNotFound": [p["name"] for p in parts if not p["found"]]}
    return {"standard": {"id": best["id"]} | _public(best), "later": later, "parts": parts, "differences": differences, "summary": summary}
