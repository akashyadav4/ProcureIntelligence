"""Which way of turning an uploaded PDF into text comes closest to the World Bank's own text export?

For reports the corpus holds both ways (the stored PDF and the World Bank's text), each candidate extractor is run on
the PDF and scored against the World Bank's text:

    similarity   the same words in the same order, over the whole document (textcompare.similarity)
    agreement    the share of the passages cut from the World Bank's text that the same chunker also cuts from the
                 candidate's text: same anchor (section and paragraph), nearly the same words. This is what search
                 and citations depend on, so it decides.

Candidates (each joins pages with a form feed unless its name says otherwise):

    uploads              what the upload path does now (intake.extract, then intake.process.document_text)
    pypdf, blank lines   pypdf's default mode, pages joined as uploads join them
    pypdf                the same pages, joined with form feeds as the World Bank's text is
    pypdf layout         pypdf's layout mode, which keeps lines and spacing closer to the page
    pdfplumber           pdfplumber's text extraction
    pdftotext            Poppler's pdftotext, when it is installed (the World Bank's export looks like its output)

Only reports whose World Bank text has page breaks are sampled, so every candidate is compared with a paged text.
Reads the database read-only; writes nothing but its report.

    python -m procintel.debugrun.measure_extractors [n_per_type]      # default 10 completion reports + 10 ISRs
"""
from __future__ import annotations

import json
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Callable

from procintel.core import blob, db, paths
from procintel.debugrun import textcompare
from procintel.ingestion import chunk, doc_tables, supervision
from procintel.ingestion.wb_client import ICR_TYPE
from procintel.intake import extract, process

FORM_FEED = "\x0c"


# --- the candidates ----------------------------------------------------------------------------------------------

def _pypdf_pages(pdf: Path, layout: bool = False) -> list[str]:
    from pypdf import PdfReader
    mode = {"extraction_mode": "layout"} if layout else {}
    return [p.extract_text(**mode) or "" for p in PdfReader(str(pdf)).pages]


def _pdfplumber_pages(pdf: Path) -> list[str]:
    import pdfplumber
    with pdfplumber.open(str(pdf)) as doc:
        return [p.extract_text() or "" for p in doc.pages]


def _pdftotext(pdf: Path) -> str:
    """pdftotext -layout writes a form feed after every page, like the World Bank's export."""
    out = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True, timeout=300)
    out.check_returncode()
    return out.stdout


def candidates() -> dict[str, Callable[[Path], str]]:
    """name -> function from a PDF to the full text the chunker would be given."""
    found = {
        "uploads (intake.extract)": lambda pdf: process.document_text(extract.pages_ocr(pdf, "pdf")[0]),
        "pypdf, blank lines": lambda pdf: process.document_text(_pypdf_pages(pdf)),
        "pypdf": lambda pdf: FORM_FEED.join(_pypdf_pages(pdf)),
        "pypdf layout": lambda pdf: FORM_FEED.join(_pypdf_pages(pdf, layout=True)),
        "pdfplumber": lambda pdf: FORM_FEED.join(_pdfplumber_pages(pdf)),
    }
    if shutil.which("pdftotext"):
        found["pdftotext"] = _pdftotext
    return found


# --- scoring ------------------------------------------------------------------------------------------------------

def _passages(doc_type: str, text: str) -> list[tuple[str, str]]:
    """(anchor, text) of the searched text passages the chunker cuts from `text` (tables and figures left out: they
    come from the PDF either way)."""
    return [(f"{c.section}|{c.para}", c.text) for c in chunk.chunks_for(doc_type, text) if c.kind == "text"]


def sample(n_per_type: int) -> list[dict]:
    """Reports with a stored PDF and a paged World Bank text, n of each type, in a fixed order."""
    con = db.connect(read_only=True)
    try:
        out = []
        for doc_type in (ICR_TYPE, supervision.ISR_TYPE):
            rows = con.execute("""
                SELECT d.doc_id, d.doc_type, d.text FROM documents d
                WHERE d.doc_type = ? AND strpos(d.text, chr(12)) > 0
                ORDER BY hash(d.doc_id)""", [doc_type]).fetchall()
            for doc_id, ty, text in rows:
                if len([r for r in out if r["doc_type"] == ty]) >= n_per_type:
                    break
                if blob.store().get(doc_tables.pdf_key(doc_id)) is not None:
                    out.append({"doc_id": doc_id, "doc_type": ty, "text": text})
        return out
    finally:
        con.close()


def measure(n_per_type: int = 10) -> dict:
    reports, makers = sample(n_per_type), candidates()
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        for r in reports:
            pdf = Path(tmp) / f"{r['doc_id']}.pdf"
            pdf.write_bytes(blob.store().get(doc_tables.pdf_key(r["doc_id"])))
            bank_passages = _passages(r["doc_type"], r["text"])
            for name, make in makers.items():
                t = time.time()
                try:
                    text = make(pdf)
                except Exception as e:      # one failing extractor must not stop the comparison
                    rows.append({"doc_id": r["doc_id"], "doc_type": r["doc_type"], "candidate": name, "error": str(e)})
                    continue
                agree = textcompare.chunk_agreement(_passages(r["doc_type"], text), bank_passages)
                rows.append({"doc_id": r["doc_id"], "doc_type": r["doc_type"], "candidate": name,
                             "similarity": round(textcompare.similarity(text, r["text"]), 3),
                             "agreement": agree["agreement"], "passages": agree["our_passages"],
                             "bank_passages": agree["bank_passages"], "seconds": round(time.time() - t, 2)})
            print(f"  {r['doc_id']} done", file=sys.stderr)

    summary = {}
    for name in makers:
        for label, kind in (("all", None), ("ICR", ICR_TYPE), ("ISR", supervision.ISR_TYPE)):
            ok = [x for x in rows if x["candidate"] == name and "error" not in x and kind in (None, x["doc_type"])]
            if ok:
                summary.setdefault(name, {})[label] = {
                    "similarity": round(statistics.mean(x["similarity"] for x in ok), 3),
                    "agreement": round(statistics.mean(x["agreement"] or 0 for x in ok), 3),
                    "reports": len(ok)}
    return {"reports": [r["doc_id"] for r in reports], "summary": summary, "rows": rows}


if __name__ == "__main__":
    result = measure(int(sys.argv[1]) if len(sys.argv) > 1 else 10)
    out = paths.DATA_DIR / "debug" / "_extractor_measurement.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=1))
    print(json.dumps(result["summary"], indent=1))
    print(f"full report: {out}")
