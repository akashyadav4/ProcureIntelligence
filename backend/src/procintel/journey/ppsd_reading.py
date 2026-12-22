"""Step 2 from the source: what a PPSD states, read from the document itself, for the specialist to confirm.

No model is called. PPSDs state the procurement risk rating in a sentence and their contracts in a summary table (the Bank's template), so both are read directly,
each value with the words it came from. What needs judgement (is Early Market Engagement planned? are Rated Criteria described?) is never decided here: the
passages that mention it are returned and the specialist chooses. A cost in another currency, or with none stated, is not copied into a field that means US$.
"""
from __future__ import annotations

import re

from dateutil import parser as dateparser

from procintel.journey import methods

RISKS = "high|substantial|moderate|low"
_RATING = re.compile(rf"(?:\b(?:overall|initial|residual|the)\s+)*procurement\s+risk(?:\s+rating)?\b(?!\s+(?:analysis|management))(?P<mid>[^.;]{{0,90}}?)(?:\bis|\bas|\bat|:)\s*[“\"'‘]?(?P<value>{RISKS})\b(?!\s*/)",
                     re.IGNORECASE)
PASSAGES = {
    "earlyMarketEngagement": ("Early Market Engagement", r"early\s+market\s+engagement|market\s+(?:engagement|sounding|consultation)"),
    "localLabourAssessment": ("the local labour market assessment", r"local\s+labou?r"),
    "ratedCriteriaDescribed": ("Rated Criteria", r"rated\s+criteria"),
}
MAX_PASSAGES = 4
CONSULTING = ("INDV", "QCBS", "CQS", "LCS", "QBS", "FBS")   # methods only used for consulting services
MAX_HEADER_ROWS = 3


def _flat(text) -> str:
    return re.sub(r"[^a-z0-9$€/&]+", "", (text or "").lower())


def _words(cell) -> str:
    return re.sub(r"\s+", " ", cell or "").strip()


def _tidy(cell) -> str:
    """A cell on one line. Words are wrapped at spaces, but a narrow column also breaks a word or a number in two ("evaluate / d cost", "8,020,00 / 0")."""
    text = re.sub(r"(?<=[\d,])\s*\n\s*(?=\d)", "", cell or "")
    text = re.sub(r"(?<=[a-z])\n(?=[a-z]\b)", "", text)
    return _words(text)


# ---- the rating ----

def _ratings(pages: list[str]) -> list[dict]:
    out = []
    for n, page in enumerate(pages, 1):
        text = _words(page)
        for m in _RATING.finditer(text):
            if re.search(r"\bnot\b", m["mid"] or "", re.IGNORECASE) or re.search(rf"\bnot\s+{m['value']}", text[m.start():m.end() + 1], re.IGNORECASE):
                continue
            out.append({"value": m["value"].lower(), "sourceText": m.group(0).strip(), "page": n})
    return out


def rating(pages: list[str]) -> dict | None:
    """The procurement risk rating with its sentence, or None when the document gives none or gives different ones."""
    found = _ratings(pages)
    return found[0] if found and len({r["value"] for r in found}) == 1 else None


# ---- the contracts table ----

def _column(header: str) -> str | None:
    h = _flat(header)
    if not h or len(h) > 120:
        return None
    if "evaluation" in h:
        return "evaluation"
    if re.search(r"cost|amount", h):
        return "cost" if re.search(r"estimat|total|overall|amount", h) and not re.search(r"breakdown|finance|actual", h) else None
    if re.search(r"title|description|activity|activities|item", h) and "reference" not in h:
        return "title"
    if "category" in h:
        return "category"
    if re.search(r"oversight|prior/post|reviewtype|reviewbybank|bankreview", h):
        return "review"
    if re.search(r"method|procurementarrangement", h):
        return "method"
    if re.search(r"approach|competition", h):
        return "approach"
    return None


def _header(rows: list[list], start: int) -> tuple[dict[str, int], int, str, bool, set[int]] | None:
    """(column of each field, rows the header takes, the cost header, whether it lists low-value activities, the columns with no
    heading), when a contracts table starts here: a title, a cost,
    a method and a review type, approach or category."""
    for depth in range(1, MAX_HEADER_ROWS + 1):
        block = rows[start:start + depth]
        if len(block) < depth or "activityreference" in _flat(" ".join(c or "" for c in block[0])):
            return None
        if any(re.match(r"\s*\d+\.?\s*$", (r[0] or "")) for r in block[1:]):   # a data row, not a second header line
            return None
        joined = [" ".join(r[i] or "" for r in block if i < len(r)) for i in range(len(block[0]))]
        cols: dict[str, int] = {}
        for i, h in enumerate(joined):
            if (key := _column(h)) and key not in cols:
                cols[key] = i
        if {"title", "cost", "method"} <= set(cols) and {"review", "approach", "category"} & set(cols):
            while depth < MAX_HEADER_ROWS and start + depth < len(rows):   # a unit such as "(US$)" can stand on a heading line of its own
                more = rows[start + depth]
                if not _words("".join(c or "" for c in more)) or any(_words(c) and (re.search(r"\d", c) or i == cols["title"]) for i, c in enumerate(more)) or sum(bool(_words(c)) for c in more) > 2 or _section(" ".join(c or "" for c in more)):
                    break
                joined, depth = [f"{h} {more[i] or ''}" if i < len(more) else h for i, h in enumerate(joined)], depth + 1
            # the template's table of low-value, low-risk activities: Activity, Category, Estimated cost, Procurement arrangement
            low = _flat(joined[cols["title"]]) in ("activity", "activities") and "arrangement" in _flat(joined[cols["method"]])
            return cols, depth, joined[cols["cost"]], low, {i for i, h in enumerate(joined) if not _words(h)}
    return None


def _section(text: str) -> str | None:
    t = _flat(text)
    if t.startswith("non") and "consult" in t:
        return "non_consulting"
    if re.match(r"works?\b|works$", t) or t == "civilworks":
        return "works"
    if t.startswith("goods"):
        return "goods"
    if t.startswith("consult"):
        return "consulting"
    return None


def _category(text: str, section: str | None, method: str | None) -> str | None:
    t = _flat(text)
    if t:
        if t in ("csic", "individualconsultant", "ic") or "individual" in t:
            return "consulting_individual"
        if t == "csfirm" or "consultingfirm" in t:
            return "consulting_firm"
        if t in ("noncs", "ncs"):
            return "non_consulting"
        section = _section(text) or ("consulting" if t == "cs" else None)
    if section is None and method in CONSULTING:
        section = "consulting"
    if section != "consulting":
        return section
    if method == "INDV":
        return "consulting_individual"
    return "consulting_firm" if method in CONSULTING else None   # a direct selection can be a firm or a person


def _competition(text: str) -> str | None:
    t = _flat(text)
    if "limited" in t:
        return "limited"
    if "direct" in t:
        return "direct"
    reach = {w for w, start in (("international", r"internati"), ("national", r"(?<!inter)nati")) if re.search(start, t)}   # a page break can cut the word
    if len(reach) == 1:
        return reach.pop()
    return "open" if "open" in t and not reach else None


def _cost(cell: str, header: str) -> tuple[float | None, str | None]:
    """(US$, why not). The header or the cell must say dollars; a header in millions is multiplied out."""
    text, h = re.sub(r"\s+", "", cell or ""), _flat(header)
    m = re.match(r"^(?:us\$|usd|\$)?(\d[\d,]*(?:\.\d+)?)", text, re.IGNORECASE)
    if not m:
        return None, None
    if re.search(r"eur|€", h + text.lower()) or re.search(r"gbp|£|xof|xaf", h + text.lower()):
        return None, "EUR" if re.search(r"eur|€", h + text.lower()) else "another currency"
    if not re.search(r"\$|usd", h + text.lower()):
        return None, "no currency"
    value = float(m[1].replace(",", ""))
    if re.search(r"musd|us\$m|usdm|million|\$m\b", h):
        value *= 1_000_000
    return (value or None), None


def _starts_table(rows: list[list]) -> bool:
    return any(_header(rows, i) for i in range(min(3, len(rows))))


def _joined_pages(tables: list[tuple[int, list[list]]]) -> list[tuple[int, list[list]]]:
    """The tables with a row that a page break cut in two put back together: the next page starts with the rest of its title and no cost, method or review."""
    out: list[tuple[int, list[list]]] = []
    cols, holder = None, None
    for page, rows in tables:
        rows = [list(r) for r in rows]
        found = next((h for i in range(min(3, len(rows))) if (h := _header(rows, i))), None)
        if found:
            cols, holder = found[0], rows
        elif cols and holder and rows and len(rows[0]) == len(holder[0]):
            first = rows[0]
            blank = [k for k in ("cost", "method", "review") if k in cols and _words(first[cols[k]])]
            if not blank and _words(first[cols["title"]]) and sum(bool(_words(c)) for c in first) > 1 and _words(holder[-1][cols["cost"]]):
                holder[-1][:] = ["\n".join(x for x in (a, b) if x) or None for a, b in zip(holder[-1], first)]
                rows = rows[1:]
            holder = rows or holder
        out.append((page, rows))
    return out


def contracts(tables: list[tuple[int, list[list]]]) -> tuple[list[dict], list[str]]:
    """(the contracts, what could not be read) from every contracts table of the document, a table that runs over pages included."""
    out, notes, currency, uncategorised = [], [], {}, []
    cols, cost_header, low, unlabelled, section, width, last_page, table_start = None, "", False, set(), None, 0, 0, 0
    parent, costless, unread = None, [], False
    for page, rows in _joined_pages(tables):
        i = 0
        if cols and page > last_page + 1:
            cols, section = None, None
        if not rows or (cols and len(rows[0]) != width and not _starts_table(rows)):
            continue   # another table in between; the contracts table may go on after it
        while i < len(rows):
            if (found := _header(rows, i)):
                (cols, depth, cost_header, low, unlabelled), width, section, table_start = found, len(rows[i]), None, len(out)
                i += depth
                continue
            row, i = rows[i], i + 1
            if not cols:
                continue
            last_page = page
            filled = [c for c in row if _words(c)]
            if not filled:
                continue
            def get(key: str) -> str:
                """The cell under a heading; when it is empty, the one beside it if that column has no heading (merged headings are drawn a column off)."""
                if key not in cols:
                    return ""
                at = cols[key]
                return next((row[i] for i in (at, at - 1, at + 1) if 0 <= i < len(row) and (i == at or i in unlabelled) and _words(row[i])), "")
            if len(filled) == 1:
                text = _words(filled[0])
                if (kind := _section(text)):
                    section = kind
                elif re.search(r"\b(RFB|RFQ|RFP|QCBS|CQS|LCS|INDV)\b", text) and re.search(r"\d", text):
                    unread = True
                    notes.append(f"A row on page {page} could not be read, its cells run together: \"{text[:110]}\". Add it by hand.")
                continue
            if re.search(r"grand\s*total", " ".join(filled), re.IGNORECASE):
                printed = _cost(get("cost"), cost_header)[0]
                if printed and not unread and not costless and not currency:
                    sums = [sum(c.get("estimatedCostUsd", 0) for c in part) for part in (out, out[table_start:])]
                    if all(abs(x - printed) >= 1 for x in sums):
                        notes.append(f"The contracts add up to US${sums[0]:,.0f}, but the document prints a grand total of US${printed:,.0f}. Check which is right.")
                continue
            title = _tidy(get("title"))
            if not title or re.search(r"\btotal\b", title, re.IGNORECASE) or re.match(r"operating\s+costs?", title, re.IGNORECASE):
                continue
            if out and not any(_words(get(k)) for k in ("cost", "method", "review")) and not (cols["title"] > 0 and _words(row[0])):
                out[-1]["title"] += " " + title   # the rest of a long title, drawn as a row of its own
                continue
            prefix = re.match(r"(works|goods|consulting|non-consulting)\s*[.:–-]\s+(.+)", title, re.IGNORECASE)
            method_text = _tidy(get("method"))
            code = methods.code(method_text)
            known = code in methods.known()
            c: dict = {"title": prefix[2] if prefix else title, "sourceText": " | ".join(_tidy(x) for x in row if _words(x)), "page": page}
            c["category"] = _category(prefix[1] if prefix else get("category"), section, code if known else None)
            if low:
                c["lowValueLowRisk"] = True
            if c["category"] is None:
                uncategorised.append(c["title"])
            value, why = _cost(get("cost"), cost_header)
            if value:
                c["estimatedCostUsd"] = value
            elif why:
                currency[why] = currency.get(why, 0) + 1
            review = _flat(get("review"))
            if review.startswith(("prior", "post")):
                c["bankOversight"] = "prior" if review.startswith("prior") else "post"
            competition = _competition(get("approach")) or (None if known else _competition(method_text))
            if competition:
                c["competition"] = competition
            if known:
                c["selectionMethod"] = code
            elif method_text and not _competition(method_text) and _flat(method_text) not in ("na", "n/a"):
                c["selectionMethod"] = method_text
            if (evaluation := _tidy(get("evaluation"))) and _flat(evaluation) not in ("na", "n/a"):
                c["evaluationMethod"] = evaluation
            number = re.sub(r"[.\s]+$", "", _words(row[0])) if cols["title"] > 0 else ""
            if (part := re.match(r"(\d+)[-.]\d+$", number)) and parent and parent[0] == part[1]:
                group = parent[1]   # "3" is the heading of "3-1", "3-2": its cost is theirs added up
                out.remove(group)
                costless = [t for t in costless if t != group["title"]]
                uncategorised = [t for t in uncategorised if t != group["title"]]
                notes.append(f"\"{group['title']}\" is left out: the rows under it are its parts.")
                parent = None
            elif not part:
                parent = (number, c)
            if not value and not why:
                costless.append(c["title"])
            out.append(c)
    if costless:
        notes.append(f"{len(costless)} contract{'s have' if len(costless) != 1 else ' has'} no cost that could be read: " + ", ".join(costless[:5]) + ("…" if len(costless) > 5 else "") + ".")
    for why, n in currency.items():
        notes.append(f"{n} contract{'s have' if n != 1 else ' has'} a cost " + ("with no currency stated" if why == "no currency" else f"in {why}") + ", so the US$ field is left blank. The amount is in the words beside it.")
    if uncategorised:
        notes.append("The table does not give the category of: " + ", ".join(uncategorised[:8]) + (f" and {len(uncategorised) - 8} more" if len(uncategorised) > 8 else "") + ". Choose it before saving.")
    return out, notes


# ---- the rest ----

def _passages(pages: list[str], pattern: str) -> list[dict]:
    out, seen = [], set()
    for n, page in enumerate(pages, 1):
        for sentence in re.split(r"(?<=[.;!?])\s+|\n\s*\n|\n(?=[A-Z•])", page):
            text = _words(sentence)
            if re.search(pattern, text, re.IGNORECASE) and text.lower() not in seen:
                seen.add(text.lower())
                out.append({"text": text[:400], "page": n})
    # "early market engagement" before a passing "market engagement"; then as they come
    out.sort(key=lambda p: not re.search(r"early\s+market", p["text"], re.IGNORECASE))
    return out[:MAX_PASSAGES]


def _form(pages: list[str]) -> str | None:
    text = _words(" ".join(pages)).lower()
    head = _words(" ".join(pages[:2])).lower()
    if re.search(r"short[\s-]+form", head):
        return "short"
    if re.search(r"long[\s-]+form", head) or ("stakeholder analysis" in text and "procurement approach options" in text):
        return "long"
    return None


def is_ppsd(pages: list[str]) -> bool:
    """Whether the document holds a PPSD, not only a mention of one: it names itself so at the start and has at least two of a PPSD's own sections."""
    head, text = _words(" ".join(pages[:2])).lower(), _words(" ".join(pages)).lower()
    titled = any(re.fullmatch(r"(?:draft\b.{0,20})?\s*(?:project\s+)?procurement strategy for development\s*(?:\(\s*ppsd\s*\))?", _words(line), re.IGNORECASE)
                 for page in pages[:2] for line in page.splitlines())
    named = "procurement strategy for development" in head or re.search(r"\bppsd\b", head)
    sections = ("market analysis", "procurement risk analysis", "description of mitigation", "client capability", "borrower capability", "stakeholder analysis", "procurement objective",
                "recommended procurement approach", "procurement approach", "preferred arrangement for low", "operational context", "operating context")
    return titled or bool(named) and sum(name in text for name in sections) >= 2


def _cover_date(pages: list[str]) -> str | None:
    """The date the cover states after a bare "Date:" label ("Closing Date:" and the like are something else)."""
    m = re.search(r"(?<!\w )(?:^|[\d,.;)]\s|\n)\s*Date\s*:\s*((?:[A-Z][a-z]+\.? \d{1,2}, \d{4})|(?:\d{1,2} [A-Z][a-z]+,? \d{4})|(?:\d{4}-\d{2}-\d{2}))", "\n".join(pages[:2]))
    if not m:
        return None
    try:
        return dateparser.parse(m[1]).date().isoformat()
    except (ValueError, OverflowError):
        return None


def read_pages(pages: list[str], tables: list[tuple[int, list[list]]]) -> dict:
    """{"record": what can be proposed, "passages": text to choose from, "missing": what the specialist still has to give and why}."""
    record: dict = {}
    passages: dict[str, list[dict]] = {}
    missing: list[str] = []
    if (form := _form(pages)):
        record["form"] = form
    found = _ratings(pages)
    if len({r["value"] for r in found}) == 1:
        record["overallRiskRating"] = found[0]
    elif found:
        passages["overallRiskRating"] = [{"text": r["sourceText"], "page": r["page"]} for r in {r["sourceText"]: r for r in found}.values()][:MAX_PASSAGES]
        missing.append("The document gives more than one procurement risk rating; choose the one that applies.")
    else:
        missing.append("No sentence states a procurement risk rating (low, moderate, substantial or high).")
    for field, (name, pattern) in PASSAGES.items():
        passages[field] = _passages(pages, pattern)
        if not passages[field]:
            missing.append(f"The document does not mention {name}.")
    rows, notes = contracts(tables)
    if rows:
        record["contracts"] = rows
    else:
        missing.append("No contracts summary table was found, so the contracts have to be added by hand.")
    missing += notes
    if (dated := _cover_date(pages)):
        record["documentDate"] = dated
    else:
        missing.append("The PPSD does not state its own date on the cover. It is not filled in from the file, which is often newer than the PPSD inside it.")
    return {"record": record, "passages": passages, "missing": missing}
