"""Makes rules/standards.json: the fixed clauses of the Bank's Standard Procurement Documents, taken from the Word files the Bank publishes.

    python -m procintel.journey.standards_build <folder with the .docx files> <file with one source address per line>

Run it when the Bank issues a new edition. The Instructions to Bidders, the Fraud and Corruption section and the General Conditions are kept; the sections the borrower
fills in are not. A works document has no General Conditions of its own (it refers to the FIDIC ones), so it has two parts. Clause numbers and headings come from the document's own
contents list. Texts that several editions share are stored once. "titles" are the headings between the clauses ("A. General") and "side"
those that follow a clause's heading: not compared, but known, so they are not taken for added text.
"""
from __future__ import annotations

import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

OUT = Path(__file__).parent / "rules" / "standards.json"
MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
# part: (its section number, the number of the section after it)
SECTIONS = {"ITB": ("I", "II"), "FC": ("VI", "VII"), "GCC": ("VIII", "IX")}


MARGIN = "margin"   # the style given to a short text in the first column of a table: the clauses stand beside their headings


def paragraphs(path: Path) -> list[tuple[str, str]]:
    """(style, text) of every paragraph with text, those in tables where they stand."""
    import docx
    from docx.table import Table

    def walk(container, margin=False):
        for block in container.iter_inner_content():
            if isinstance(block, Table):
                seen = set()
                for row in block.rows:
                    for k, cell in enumerate(row.cells):
                        if cell._tc not in seen:   # a merged cell is given once for each column it covers
                            seen.add(cell._tc)
                            yield from walk(cell, k == 0 and any(c._tc is not cell._tc and c.text.strip() for c in row.cells))
            elif (text := re.sub(r"\s+", " ", block.text).strip()):
                yield MARGIN if margin and len(text.split()) <= 15 else block.style.name, text
    return list(walk(docx.Document(str(path))))


def footnotes(path: Path) -> list[str]:
    """The document's footnotes. A PDF prints them in the middle of a page's text; known, they are not taken for added text."""
    import zipfile
    from xml.etree import ElementTree
    with zipfile.ZipFile(path) as z:
        if "word/footnotes.xml" not in z.namelist():
            return []
        root = ElementTree.fromstring(z.read("word/footnotes.xml"))
    w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    texts = [re.sub(r"\s+", " ", "".join(t.text or "" for t in note.iter(f"{w}t"))).strip() for note in root.iter(f"{w}footnote")]
    return list(dict.fromkeys(t for t in texts if len(t) > 20))


def _section_starts(paras: list[tuple[str, str]], number: str) -> list[int]:
    """Where a section's heading stands: not in a contents list, and not in a list of the sections (another section's name follows at once)."""
    def named(i: int, n: str = "[IVX]+") -> bool:
        return i < len(paras) and bool(re.match(rf"Section {n}\s*[-–.]", paras[i][1])) and not paras[i][0].lower().startswith("toc")
    return [i for i in range(len(paras)) if named(i, number) and not (named(i - 1) or named(i + 1)) and len(paras[i][1]) < 140]


def _key(text: str) -> str:
    return re.sub(r"\W+", "", text).lower()


def clauses(paras: list[tuple[str, str]], part: str) -> tuple[list[dict], list[str]]:
    """([{"n", "heading", "side", "paras"}], the titles between the clauses). What stands before the first heading is left out."""
    first, after = SECTIONS[part]
    ends = _section_starts(paras, after)
    starts = [i for i in _section_starts(paras, first) if not ends or i < ends[-1]]
    if not (starts and ends):
        return [], []
    if part != "FC":   # the last heading that a contents list follows; the heading is printed again after that list
        starts = [i for i in starts if any(style.lower().startswith("toc") for style, _ in paras[i + 1:i + 6])]
    region = paras[starts[-1]:ends[-1]] if starts else []
    toc = [i for i, (style, _) in enumerate(region) if style.lower().startswith("toc")]
    if part == "FC":
        body = [t for _, t in region if not re.match(r"Section VI\b|\(Section VI|PART\b", t, re.IGNORECASE)]
        return [{"n": "1", "heading": "Fraud and Corruption", "side": [], "paras": body}], []
    waiting = [(m[1], m[2]) for i in toc if (m := re.match(r"(\d+(?:\.\d+)?)\.?\s*(.+?)[\s.]*\d*$", region[i][1]))]
    out: list[dict] = []
    titles: list[str] = []
    for style, text in region[toc[-1] + 1:] if toc else []:
        if waiting and _key(re.sub(r"^\d+(?:\.\d+)?\.?\s*", "", text)) == _key(waiting[0][1]):
            n, heading = waiting.pop(0)
            out.append({"n": n, "heading": heading, "side": [], "paras": []})
        elif not waiting and re.match(r"(?:GCC\s+)?(?:Appendix|Attachment)\b", text, re.IGNORECASE):
            break   # the appendices repeat Section VI and hold forms the borrower fills in
        elif style == MARGIN or re.fullmatch(r"(?:[A-H]\.\s*)?[A-Z][A-Za-z ,]{3,59}[a-z]", text) or re.match(r"Section [IVX]+\b", text):
            titles.append(text)
            if out:
                out[-1]["side"].append(text)
        elif out:
            out[-1]["paras"].append(text)
    if waiting:
        raise ValueError(f"{part}: the contents list names {waiting[0]}, which was not found in the text")
    return [c for c in out if c["paras"]], list(dict.fromkeys([*titles, *(c["heading"] for c in out if not c["paras"])]))


def edition(paras: list[tuple[str, str]]) -> str:
    """The first date under "Revisions": the newest edition is listed first. "2023-07"."""
    for _, text in paras[:80]:
        if (m := re.fullmatch(rf"({MONTHS}),?\s+(20\d\d)", text)):
            return f"{m[2]}-{MONTHS.split('|').index(m[1]) + 1:02d}"
    raise ValueError("no edition date")


def read(path: Path) -> dict:
    paras = paragraphs(path)
    cover = " ".join(t for _, t in paras[:next(i for i, p in enumerate(paras) if "subject to copyright" in p[1])])
    return {"file": path.name, "edition": edition(paras), "cover": cover, "notes": footnotes(path), "parts": {p: found for p in SECTIONS if (found := clauses(paras, p))[0]}}


def _title(doc: dict) -> str:
    """The cover's name without the parts that say where it is used."""
    name = re.sub(r"^STANDARD PROCUREMENT s?DOCUMENT\s*", "", doc["cover"], flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", name).strip()


def main(folder: str, addresses: str) -> None:
    urls = {u.rsplit("/", 1)[-1]: u for u in Path(addresses).read_text().split()}
    files = sorted(Path(folder).glob("*.docx"))
    with ProcessPoolExecutor() as pool:
        docs = list(pool.map(read, files))
    texts: dict[str, int] = {}
    out = []
    for d in docs:
        parts = {p: {"titles": titles, "clauses": [{"n": c["n"], "heading": c["heading"], "side": c["side"], "paras": [texts.setdefault(t, len(texts)) for t in c["paras"]]} for c in cs]}
                 for p, (cs, titles) in d["parts"].items()}
        out.append({"id": Path(d["file"]).stem, "title": _title(d), "edition": d["edition"], "url": urls[d["file"]], "notes": [texts.setdefault(t, len(texts)) for t in d["notes"]], "parts": parts})
        print(d["edition"], {p: (len(x["clauses"]), sum(len(c["paras"]) for c in x["clauses"])) for p, x in parts.items()}, Path(d["file"]).stem[4:70], "|", _title(d)[:200])
    OUT.write_text(json.dumps({"note": "Text of the World Bank's Standard Procurement Documents, copyright The World Bank, reproduced for non-commercial use from the files at each url. "
                                       "Made by procintel.journey.standards_build; do not edit.", "standards": out, "texts": list(texts)}, ensure_ascii=False, separators=(",", ":")).replace('","', '",\n"') + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
