"""Stage 1, Source: get the document into the run's folder and describe it.

Two ways in (chosen when the run is created, procintel.debugrun.runs):
  upload  the PDF is already in the run's folder. If it is byte-for-byte a report the corpus holds, the World Bank's
          text of that report is copied in too, so stage 3 can compare our extraction with it.
  corpus  a report already in the corpus: its World Bank text and its PDF are copied into the run's folder (the PDF
          from the pipeline's stored copy, or downloaded when there is none).
"""
from __future__ import annotations

from procintel.debugrun import corpus, pdfview
from procintel.debugrun.engine import Stage, StageContext, StageResult


def run(ctx: StageContext) -> StageResult:
    pdf, way = ctx.path("source.pdf"), ctx.meta["way"]
    pdf_from, matched = "uploaded", None

    if way == "corpus":
        doc = corpus.get(ctx.meta["doc_id"])
        if doc is None:
            raise RuntimeError(f"report {ctx.meta['doc_id']} is not in the corpus")
        ctx.path("bank.txt").write_text(doc["text"])
        try:
            pdf_from = corpus.copy_pdf(doc["doc_id"], doc["pdf_url"], pdf)
        except Exception as e:      # the text still works without the PDF; tables and figures then have nothing to read
            pdf_from = f"no PDF ({e})"
        ctx.remember(title=doc["title"], corpus_doc_type=doc["doc_type"], project_id=doc["project_id"],
                     bank_text=bool(doc["text"]))
    else:
        matched = corpus.match_upload(corpus.sha256(pdf.read_bytes()))
        if matched:
            doc = corpus.get(matched)
            ctx.path("bank.txt").write_text(doc["text"] if doc else "")
            ctx.remember(matched_doc_id=matched, bank_text=bool(doc and doc["text"]))
        else:
            ctx.remember(bank_text=False)

    has_pdf = pdf.exists()
    sizes = pdfview.page_sizes(pdf) if has_pdf else []
    ctx.remember(has_pdf=has_pdf, page_sizes=sizes)
    return StageResult(
        params={"way in": way, "PDF from": pdf_from},
        summary={
            "file": ctx.meta.get("filename") or ctx.meta.get("doc_id"),
            "title": ctx.meta.get("title"),
            "size_kb": round(pdf.stat().st_size / 1024) if has_pdf else None,
            "pages": len(sizes),
            "sha256": corpus.sha256(pdf.read_bytes())[:12] if has_pdf else None,
            "matches_corpus_report": matched,
            "world_bank_text": ctx.meta.get("bank_text", False),
        },
    )


STAGE = Stage("source", "Source", "document", "Takes the uploaded PDF or the picked corpus report into the sandbox.", run)
