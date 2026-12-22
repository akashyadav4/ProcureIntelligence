"""Step 5 from the source: the facts of an evaluation report, read from the report itself for the specialist to confirm.

No model is called. Borrowers fill in the Bank's Procurement Evaluation Report template (May 2024) or the older Standard Bid Evaluation Form; both are lists of fixed labels, and
only what stands beside a label is read. PRISM never names, ranks or judges a bidder: the words returned with a value are the label and the value, never what stands between or
around them, so a bidder's name cannot come through. A value given two ways is not decided.
"""
from __future__ import annotations

import re

from procintel.journey import methods
from procintel.journey.document_text import Text, date_in

NEAR = 190   # characters after a label in which its value is looked for
_BIDS = r"(?:Bids?|Proposals?)(?:\s*/\s*(?:Bids?|Proposals?))?"
_NUMBERS = {w: i for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(), 1)}


def _rx(pattern: str) -> re.Pattern:
    return re.compile(pattern, re.IGNORECASE)


REPORT_DATE = _rx(r"Date of Submission\s*:|Date of (?:the )?Evaluation Report\s*:")
DEADLINE = _rx(rf"Deadline for (?:the )?submission(?: of (?:the )?{_BIDS})?|{_BIDS} submission deadline")
OPENING = _rx(rf"(?:Date of )?{_BIDS} opening(?! *,? date sent)")
FINANCIAL = _rx(r"\(ii\)\s*Financial (?:Proposal|Part|Envelope)|(?:Date of )?(?:Public )?Opening of (?:the )?Financial (?:Proposal|Part|Envelope)s?")
VALID = _rx(rf"{_BIDS} valid until|{_BIDS} validity (?:date|expires on|until)")
METHOD = _rx(r"(?:Procurement|Selection) Method|Method of Procurement(?: \(check one\))?")
REFERENCE = _rx(r"Activity Reference No\.?\s*:?|Identification Number\s*:?|Contract (?:number|No\.?)(?: \(identification\))?\s*:?")
AWARD = _rx(r"\b1[01]\.?\s*Proposed (?:Contract )?Award(?:\s*\d{1,2}(?=\s))?")
COUNT = _rx(rf"(?:Number of {_BIDS} (?:submitted|received)|\b\d\.\s*Proposals\s*/\s*bids received)\s*[:.]?\s*(?P<n>\d{{1,3}})(?![\d.,/])")
COUNT_SENTENCE = _rx(rf"\b(?:(?P<w>{'|'.join(_NUMBERS)})(?:\s*\((?P<p>\d{{1,3}})\))?|(?P<n>\d{{1,3}}))\s+{_BIDS} (?:were|was|have been) (?:received|submitted)")
# where the value of one label ends: the start of the next item of either form
_NEXT = _rx(rf"{REPORT_DATE.pattern}|{DEADLINE.pattern}|{OPENING.pattern}|Record of {_BIDS}|Number of {_BIDS}|{_BIDS} valid|{_BIDS} validity|date of (?:the )?Bank|Signatures? of|"
            r"Name of|Country\s*:|Recommendation\s*:|Prior Review|Estimated Cost|Activity (?:Title|Reference)|Description of|Identification Number|Contract (?:Name|description)|"
            r"Disbursement Category|Domestic Preference|Type of Procurement|\bBAFO\b")
_AMOUNT = re.compile(r"^\W{0,3}(US\$|[A-Z]{3})\s*(\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?(?![\d.,])|\d[\d.,]*\d|\d)(?!\s*%)")
_STEP_REFERENCE = re.compile(r"\b[A-Z]{2}-[A-Z0-9.&_ -]{2,60}?-\d{4,7}-(?:GO|CW|CS|NC)(?:-[A-Z]{3,4})?\b")


def _windows(doc: Text, label: re.Pattern):
    """(the label's match, what follows it up to the next item)."""
    for m in label.finditer(doc.text):
        tail = doc.text[m.end():m.end() + NEAR]
        stop = _NEXT.search(tail, 1)
        yield m, tail[:stop.start()] if stop else tail


def _dates(doc: Text, label: re.Pattern, last: bool = False) -> list[dict]:
    """The date beside each place the label stands; with `last`, the last one there (an extension comes after the original date)."""
    out = []
    for m, window in _windows(doc, label):
        found, at = None, 0
        while (hit := date_in(window[at:])):
            found = {"value": hit[0], "written": window[at + hit[1]:at + hit[2]], "label": m[0].strip(" :"), "page": doc.page(m.start())}
            at += hit[2]
            if not last:
                break
        if found:
            out.append(found)
    return out


def _amount(written: str) -> float | None:
    """45,300,000.50 / 1.234.567,89 / 25 000 000. '1.234' can be a thousand or one and a bit, so it is not read."""
    text = re.sub(r"\s+", " ", written.strip(" .,"))
    if re.fullmatch(r"\d+", text):
        return float(text)
    m = re.fullmatch(r"(\d{1,3}(?:([., ])\d{3})(?:\2\d{3})*)(?:([.,])(\d{1,2}))?", text)
    if m and m[2] != m[3] and (m[2] == " " or m[3] or m[2] == "," or text.count(m[2]) > 1):
        return float(re.sub(r"\D", "", m[1]) + "." + (m[4] or "0"))
    m = re.fullmatch(r"(\d+)[.,](\d{2})", text)
    return float(f"{m[1]}.{m[2]}") if m else None


def is_evaluation_report(pages: list[str]) -> bool:
    head = re.sub(r"\s+", " ", " ".join(pages[:3]))[:6000]   # a Word file is one page
    text = re.sub(r"\s+", " ", " ".join(pages))
    titled = re.search(r"\bEvaluation Report\b", head, re.IGNORECASE)
    bidding_document = re.search(r"\bRequest for (?:Bids|Proposals)\b|\bPublished \w+ 20\d\d", head, re.IGNORECASE)
    own = REPORT_DATE.search(text) or COUNT.search(text) or COUNT_SENTENCE.search(text) or AWARD.search(text)
    return bool(titled and own) and not (bidding_document and bidding_document.start() < titled.start())


def read_pages(pages: list[str]) -> dict:
    """{"entry": the step 5 facts found, "words": label, value and page of each, "missing": what was not read and why}."""
    doc = Text(pages)
    entry: dict = {}
    words: list[dict] = []
    missing: list[str] = []

    def put(field: str, value, label: str, written: str, page: int) -> None:
        entry[field] = value
        words.append({"field": field, "text": f"{label}: {written}", "page": page})

    for field, label, last, name, needed in (("evaluationReportDate", REPORT_DATE, False, "date of the report", True), ("submissionDate", DEADLINE, True, "submission deadline", True),
                                             ("openingDate", OPENING, False, "bid opening date", True), ("financialOpeningDate", FINANCIAL, False, "date the financial envelopes were opened", False),
                                             ("bidValidUntil", VALID, True, "date the bids are valid until", True)):
        found = _dates(doc, label, last)
        read = {f["value"] for f in found if f["value"]}
        if len(read) == 1:
            f = next(f for f in found if f["value"])
            put(field, f["value"], f["label"], f["written"], f["page"])
        elif len(read) > 1:
            missing.append(f"The report gives more than one {name}: {', '.join(sorted(read))}. Enter the right one.")
        elif found:
            missing.append(f'The {name} is written "{found[0]["written"]}", which can be read two ways or is not a real date. Enter it.')
        elif needed:
            missing.append(f"The {name} could not be read.")

    counts = [(int(m["n"]), m) for m in COUNT.finditer(doc.text)]
    counts += [(int(m["p"] or m["n"] or _NUMBERS[m["w"].lower()]), m) for m in COUNT_SENTENCE.finditer(doc.text)]
    distinct = sorted({n for n, _ in counts})
    if len(distinct) == 1:
        n, m = counts[0]
        put("bidsReceived", n, "Bids received", m[0].strip(), doc.page(m.start()))
    else:
        missing.append(f"The report gives different numbers of bids received: {', '.join(map(str, distinct))}." if distinct else "The number of bids received could not be read.")

    for m, window in _windows(doc, METHOD):
        hit = next((w for size in range(6, 0, -1) if methods.code(w := " ".join(window.split()[:size])) in methods.known()), None) if window.strip() else None
        if hit and "check one" not in m[0].lower():   # "(check one) ICB LIB Other" are boxes to tick
            put("method", methods.code(hit), m[0].strip(" :"), hit, doc.page(m.start()))
            break

    for step_only in (True, False):      # a STEP reference anywhere beside a label is worth more than a borrower's own number
        for m in REFERENCE.finditer(doc.text):
            window = doc.text[m.end():m.end() + 80]
            hit = _STEP_REFERENCE.search(window) if step_only else re.match(r"\s*(?=\S*\d)(?=\S*[A-Za-z])([A-Za-z0-9][\w./()&-]{2,60})(?=\s)(?!\.)", window)
            if hit and "reference" not in entry:
                put("reference", hit[0].strip(), m[0].strip(" :"), hit[0].strip(), doc.page(m.start()))
    if "reference" not in entry:
        missing.append("The report's reference number could not be read.")

    awards = []
    for m, window in _windows(doc, AWARD):
        if (hit := _AMOUNT.match(window)) and (amount := _amount(hit[2])) is not None:
            awards.append(("USD" if hit[1] == "US$" else hit[1], amount, f"{hit[1]} {hit[2].strip()}", doc.page(m.start())))
    if len({a[:2] for a in awards}) == 1:
        currency, amount, written, page = awards[0]
        put("recommendedAmount", amount, "Proposed Award", written, page)
        entry["recommendedCurrency"] = currency
        if currency == "USD":
            entry["recommendedAmountUsd"] = amount
    else:
        missing.append("The report proposes more than one award (lots). Enter the amount for this package." if awards else "The proposed award amount could not be read.")
    return {"entry": entry, "words": words, "missing": missing}
