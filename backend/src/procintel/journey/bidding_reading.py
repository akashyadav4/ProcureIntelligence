"""Step 4 from the source: the facts of a bidding document, read from the document itself for the specialist to confirm.

No model is called. Borrowers fill in the Bank's Standard Procurement Documents, whose sentences are fixed ("Bidding will be conducted through national competitive procurement
using a Request for Bids"), so the facts are read from those sentences, each with its words and page. A fact stated two ways is not decided. Two things only the whole document
shows are returned too: the submission deadline as the notice and as the Bid Data Sheet give it, and the template's blanks the borrower has not filled in.
"""
from __future__ import annotations

import re
from procintel.journey.document_text import Text, date_in

NEAR = 170   # characters after a label in which its date is looked for
_BLANK = re.compile(r"\[\s*(?:insert|select|state|indicate|specify|enter|delete)\b[^\]]{0,200}\]", re.IGNORECASE)
_BIDDERS_PART = re.compile(r"Date of this (?:Bid|Proposal) submission\s*:", re.IGNORECASE)   # the Letter of Bid: from here on the bidders fill in the blanks
_NOTICE_DEADLINE = re.compile(r"(?:Bids|Proposals) must be (?:delivered|submitted|received|uploaded)[^.]{0,160}?(?:on or before|not later than|no later than|\bbefore\b|\bby\b)", re.IGNORECASE)
_SHEET_DEADLINE = re.compile(r"deadline for (?:the )?(?:Bid|Proposal)s? submission is\s*:?", re.IGNORECASE)
_ISSUED = re.compile(r"\b(?:RFB |RFP )?Issued on\s*:", re.IGNORECASE)


def _labelled(doc: Text, label: re.Pattern) -> list[dict]:
    """The first date after each place the label stands, value None when that date cannot be read one way."""
    out = []
    for m in label.finditer(doc.text):
        if (found := date_in(doc.text[m.end():m.end() + NEAR])):
            value, start, end = found
            out.append({"value": value, "written": doc.text[m.end() + start:m.end() + end], "text": doc.text[m.start():m.end() + end].strip(), "page": doc.page(m.start())})
    return out


def _first(*groups: list[dict]) -> dict | None:
    return next((d for group in groups for d in group if d["value"]), None)


def _unread(what: str, absent: str, *groups: list[dict]) -> str:
    """What to say about a date that is not filled in: that it can be read two ways, or that there is none."""
    written = next((d["written"] for group in groups for d in group), None)
    return f'{what} is written "{written}", which can be read two ways or is not a real date. Enter it.' if written else absent


def _sentence(doc: Text, m: re.Match, before: int = 0) -> dict:
    start = max(0, m.start() - before)
    return {"text": doc.text[start:m.end()].strip()[:300], "page": doc.page(m.start())}


def _envelopes(doc: Text) -> tuple[str | None, dict | None, bool]:
    found: dict[str, dict] = {}
    for m in re.finditer(r"\b(one|two|single)\s*[-–]?\s*envelope\b(?!\s+shall\b)[^.()]{0,30}|\bin (?:a single|two separate),? sealed envelopes?", doc.text, re.IGNORECASE):
        kind = "two" if re.search(r"\btwo\b", m[0], re.IGNORECASE) else "single"
        found.setdefault(kind, _sentence(doc, m, 25))
    if len(found) == 1:
        kind, words = next(iter(found.items()))
        return kind, words, False
    return None, None, len(found) > 1


def _rated(doc: Text) -> tuple[bool | None, float | None, dict | None]:
    weight = re.search(r"weight(?:ing|ings)?\b[^.\[\]]{0,60}\bRated Criteria\b[^.%\[\]]{0,90}?(\d{1,3}(?:\.\d+)?)\s*%", doc.text, re.IGNORECASE)
    if weight and 0 < float(weight[1]) <= 100:
        return True, float(weight[1]), _sentence(doc, weight)
    used = re.search(r"(?:\bwith|\busing|\bbased on|\bapply|\bapplication of)[^.\[\]]{0,40}\bRated Criteria\b", doc.text, re.IGNORECASE)
    if used and not re.search(r"\bnot\b", used[0], re.IGNORECASE):
        return True, None, _sentence(doc, used, 40)
    return None, None, None


def _blanks(doc: Text) -> list[dict]:
    """The template's blanks in the borrower's part of the document: before the Letter of Bid, where the bidders' own blanks begin."""
    end = _BIDDERS_PART.search(doc.text)
    return [{"text": m[0], "page": doc.page(m.start())} for m in _BLANK.finditer(doc.text[:end.start()] if end else doc.text)]


def is_bidding_document(pages: list[str]) -> bool:
    head = re.sub(r"\s+", " ", " ".join(pages[:6]))
    titled = re.search(r"\bRequest for (?:Bids|Proposals)\b", head, re.IGNORECASE)
    own = re.search(r"\b(?:RFB|RFP) (?:Reference )?No|Bid Data Sheet|Instructions to Bidders|Bids must be|deadline for (?:Bid|Proposal) submission|Issued on\s*:", " ".join(pages), re.IGNORECASE)
    return bool(titled and own) and not re.search(r"procurement strategy for development", head, re.IGNORECASE)


def read_pages(pages: list[str]) -> dict:
    """{"entry": the step 4 facts found, "words": where each came from, "deadlines": as the notice and the data sheet give it, "blanks", "missing"}."""
    doc = Text(pages)
    entry: dict = {}
    words: list[dict] = []
    missing: list[str] = []

    def put(field: str, value, source: dict) -> None:
        entry[field] = value
        words.append({"field": field, "text": source["text"], "page": source["page"]})

    methods = {("RFB" if "bid" in m[1].lower() else "RFP"): m for m in reversed(list(re.finditer(r"\bRequest for (Bids|Proposals)\b", doc.text[:6000], re.IGNORECASE)))}
    if methods:
        first = min(methods, key=lambda k: methods[k].start())
        put("method", first, _sentence(doc, methods[first]))
    else:
        missing.append("The document does not name its method (Request for Bids or Request for Proposals) at the start.")

    reach = list(re.finditer(r"(?:Bidding|Procurement|The procurement|Selection)?[^.\[\]]{0,60}\bthrough (?:open )?(international|national) competitive (?:procur|bidd)[^.\[\]]{0,70}", doc.text, re.IGNORECASE))
    kinds = {m[1].lower() for m in reach}
    if len(kinds) == 1:
        s = _sentence(doc, reach[0])
        s["text"] = re.sub(r"^.*?(?=Bidding will)", "", s["text"])
        put("competition", kinds.pop(), s)
    else:
        missing.append("The document speaks of both national and international competition." if kinds else "The document does not say whether the competition is national or international.")

    kind, source, both = _envelopes(doc)
    if kind:
        put("envelopes", kind, source)
    else:
        missing.append("The document names both one and two envelopes." if both else "The document does not say how many envelopes are used.")

    rated, weight, source = _rated(doc)
    if rated:
        put("ratedCriteria", True, source)
        if weight:
            put("ratedCriteriaWeightPercent", weight, source)
        else:
            missing.append("Rated Criteria are used, but their weighting could not be read.")
    else:
        missing.append("No sentence says that Rated Criteria are used. Check the evaluation criteria.")

    issued = _labelled(doc, _ISSUED)
    if (first := _first(issued)):
        put("noticeDate", first["value"], first)
    else:
        missing.append(_unread("The date of issue", "The document has no date of issue.", issued))

    notice, sheet = _labelled(doc, _NOTICE_DEADLINE), _labelled(doc, _SHEET_DEADLINE)
    if (first := _first(sheet, notice)):
        put("submissionDate", first["value"], first)
    else:
        missing.append(_unread("The submission deadline", "No submission deadline could be read.", sheet, notice))

    ref = re.search(r"\b(?:RFB|RFP|IFB|Bid)\s*(?:Reference|Ref\.?)?\s*(?:No\.?|Number)?\s*:\s*(?!\s*\[)([A-Za-z0-9][^\s\[\]]{2,60}(?: \([A-Z0-9-]{8,}\))?)", doc.text)
    if ref and re.search(r"\d", ref[1]):
        put("reference", ref[1].strip(" .,;"), _sentence(doc, ref))
    else:
        missing.append("The document's own reference number could not be read.")
    return {"entry": entry, "words": words, "deadlines": {"notice": (_first(notice) or {}).get("value"), "dataSheet": (_first(sheet) or {}).get("value")},
            "blanks": _blanks(doc), "missing": missing}
