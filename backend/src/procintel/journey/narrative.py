"""Step 7, the brief's narrative: a few sentences that say in words what the brief rests on, each with the records it comes from.

What PRISM counted (the package, the checks, the comparable packages), what past reports say and how similar packages recorded in PRISM turned out are stated as
they are: a small model blurred such figures ("9 checks" became "9 steps") and gave one package's result to another. With an answer model set, the cited-answer
pipeline (procintel.answering) condenses the one long part, the findings that need attention. A sentence it writes stays only when the findings it cites support it:
its words and numbers come from them, it does not add or lose a "not", and it gives no verdict they do not hold; it is marked as written by the model. The checks
cannot prove every detail, so the page says the specialist must read it. Without a model the findings are only in the list below the narrative.
"""
from __future__ import annotations

import re
from collections import Counter
from statistics import median

from procintel.answering import answer
from procintel.answering.retrieve import Hit
from procintel.core import decide, llm
from procintel.journey import brief
from procintel.prediction.stats import PROC_GROUP_LABELS

MAX_LESSONS = MAX_CASES = 3
MAX_WRITTEN = 6
SUPPORT_MIN = 0.8   # share of a sentence's content words that must be in the facts it cites
_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
_NUMBER_WORDS = {w: str(i) for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve".split(), 1)}
_NOT = re.compile(r"\b(?:not|no|never|none|nor|neither|without|cannot)\b|n[’']t\b", re.I)
_VERDICT = re.compile(r"\b(?:approv\w*|clear(?:ed|ance)|no[- ]objection|complian\w*|compl(?:y|ies|ied)|satisfactor\w*|best|winn\w+)\b", re.I)


def _fact(text: str, source: dict, tell: bool = True) -> dict:
    """tell: stated in the narrative as it is. The others, the findings that need attention, are what a model condenses."""
    return {"text": text, "source": source, "tell": tell}


def _package(package_id: str, p: dict) -> dict:
    what = PROC_GROUP_LABELS.get(p.get("procGroup"), "")
    kind = ", ".join(x for x in (what.lower(), f"by {p['methodCode']}" if p.get("methodCode") else "") if x)
    text = f"This brief covers package {package_id}: {(p.get('description') or 'no description').strip().rstrip('.')}" + (f" ({kind})" if kind else "")
    return _fact(text + (f", under the {p['projectName']}" if p.get("projectName") else "") + ".", {"recordId": f"package:{package_id}", "label": f"World Bank procurement notices, package {package_id}"})


def _comparables(package_id: str, found: list[dict]) -> dict:
    days = sorted(c["tenderToAwardDays"] for c in found if c.get("tenderToAwardDays") is not None)
    text = (f"{len(days)} of {len(found)} comparable packages have a timed tender-to-award period: a median of {median(days):.0f} days, from {days[0]:.0f} to {days[-1]:.0f}." if days
            else f"{len(found)} comparable packages were found; none has a timed tender-to-award period.")
    return _fact(text, {"recordId": f"comparables:{package_id}", "label": "World Bank award records, comparable packages"})


def _lesson(lesson: dict) -> dict | None:
    cite = lesson.get("citation") or {}
    quote = " ".join(answer._candidates(re.sub(r"\s+", " ", lesson.get("text") or ""))[:2])
    if not quote or not cite.get("section"):
        return None
    where = f"{cite.get('projectName') or 'project'} ({cite['projectId']})" if cite.get("projectId") else cite.get("docType") or ""
    return _fact(f"A past report says: “{quote}”", {"document": re.sub(r"\s+(?=,|$)", "", cite.get("title") or "") or f"Report {cite.get('docId')}", "edition": where, "paragraph": cite["section"],
                                                    **({"url": cite["url"]} if cite.get("url") else {})})


def _case(case: dict) -> dict:
    done = " ".join(f"What was done: {i['what'].rstrip('.')}. What came of it: {i['result'].rstrip('.')}." for i in case.get("interventions", [])[:2])
    text = f"A similar package is recorded in PRISM: {case['packageId']} ({'; '.join(x for x in (case.get('description'), ', '.join(case.get('reasons', []))) if x)}). "
    return _fact((text + ((case.get("timing") or {}).get("text") or "") + " " + done).strip(), {"recordId": f"outcome:{case['packageId']}", "label": f"Outcome recorded in PRISM, {case['packageId']}"})


def facts(package_id: str, package: dict | None, comparables: list[dict] | None, lessons: list[dict] | None, cases: list[dict] | None) -> list[dict]:
    out = [_package(package_id, package)] if package else []
    out += [_fact(c["text"], c["source"]) for c in brief.check_counts(package_id)]
    out += [_fact(line["text"], line["source"], tell=False) for line in brief._lines(package_id) if line["result"] == "flag"]
    if comparables:
        out.append(_comparables(package_id, comparables))
    out += [f for f in map(_lesson, (lessons or [])) if f][:MAX_LESSONS]
    return out + [_case(c) for c in (cases or [])[:MAX_CASES]]


def _numbers(text: str) -> Counter:
    """The numbers of a text with how often each is there: one result cannot stand for two."""
    return Counter([n.replace(",", "") for n in _NUMBER.findall(text)] + [_NUMBER_WORDS[w] for w in re.findall(r"[a-z]+", text.lower()) if w in _NUMBER_WORDS])


def supported(sentence: str, cited: list[str]) -> bool:
    """Whether the cited facts hold what the sentence says, as far as words and numbers can tell."""
    together = " ".join(cited)
    words = answer.terms(sentence)
    return (_numbers(sentence) <= _numbers(together) and bool(_NOT.search(sentence)) == bool(_NOT.search(together))
            and {v.lower() for v in _VERDICT.findall(sentence)} <= {v.lower() for v in _VERDICT.findall(together)}
            and bool(words) and len(words & answer.terms(together)) / len(words) >= SUPPORT_MIN)


def _needed(sentence: str, cited: list[int], items: list[dict]) -> list[int]:
    """The cited facts without those that add no word or number of the sentence: a model tends to cite more than it used."""
    said = answer.terms(sentence) | set(_numbers(sentence))
    held = {c: said & (answer.terms(items[c]["text"]) | set(_numbers(items[c]["text"]))) for c in cited}
    keep = list(cited)
    for c in sorted(cited, key=lambda c: len(held[c])):
        rest = [k for k in keep if k != c]
        if rest and held[c] <= set().union(*(held[k] for k in rest)):
            keep = rest
    return keep


def _written(items: list[dict]) -> tuple[list[dict], int]:
    """(the model's sentences that their facts support, how many were left out)."""
    hits = [Hit(chunk_id=str(i), doc_id="", title="", doc_type="record", url="", section=f["source"].get("label") or f["source"].get("document") or "record", para=None,
                kind="record", text=f["text"], project_id="", project_name="", country_code="", score=0.0) for i, f in enumerate(items)]
    events = answer.generative_events("What did the checks find that needs attention?", hits, decide.available(), streaming=False, prompt="brief_narrative")
    while True:
        try:
            next(events)
        except StopIteration as done:
            sentences, dropped = done.value
            break
    out: list[dict] = []
    for s in sentences or []:
        # a remark of its own behind a supported sentence is cut off: each sentence of the text must hold by itself, and all of them together
        text = " ".join(p for p in answer._SENT.split(s["text"]) if supported(p, [items[c]["text"] for c in _needed(p, s["citations"], items)]))
        if text in {o["text"] for o in out}:
            continue
        cited = _needed(text, s["citations"], items)
        if not supported(text, [items[c]["text"] for c in cited]):
            dropped += 1
            continue
        out.append({"text": text, "sources": [items[c]["source"] for c in cited], "written": True})
    return out[:MAX_WRITTEN], dropped


def write(items: list[dict]) -> dict:
    """{"sentences": [{"text", "sources", "written": True when a model wrote it}], "note": how it was made, "model": the model that wrote in it or None}."""
    found = [f for f in items if not f["tell"]]
    written, dropped, tried = [], 0, bool(found) and llm.available()
    if tried:
        try:
            written, dropped = _written(found)
        except Exception:   # model down, timeout or a cut reply: the rest of the narrative stands without it
            pass
    at = next((i for i, f in enumerate(items) if not f["tell"]), len(items))
    own = [[{"text": f["text"], "sources": [f["source"]]} for f in part if f["tell"]] for part in (items[:at], items[at:])]
    note = "Put together from the records it names; no language model wrote any of it."
    if written:
        one = len(written) == 1
        note = (f"{len(written)} sentence{' on the findings was' if one else 's on the findings were'} written by {llm.model_name()} and checked against the findings named, which does not prove every "
                "detail: read them before you sign. The others are PRISM's own words or quotes.")
        if dropped:
            note += f" {dropped} more sentence{' was' if dropped == 1 else 's were'} left out because the findings did not support {'it' if dropped == 1 else 'them'}."
    elif tried:
        note += " The language model gave nothing the findings support."
    return {"sentences": own[0] + written + own[1], "model": llm.model_name() if written else None, "note": note}
