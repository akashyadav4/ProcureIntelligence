"""Stage 3, Text extraction: the text of every page, and the exact text the chunker will be given.

  upload  our extractor (intake.extract: pypdf, with OCR for pages that have no text layer), and the pages joined the
          way the upload path joins them (intake.process.document_text).
  corpus  the World Bank's own text export, which is what the real pipeline chunks for fetched reports (pages are
          separated by form feeds). When the PDF is there, our extractor is run on it too, for comparison.

When both texts exist (a corpus report, or an upload that is byte-for-byte a corpus report), each page of ours is
compared with the World Bank's (procintel.debugrun.textcompare).

"pages the chunker sees" counts the form feeds in the text to chunk: the completion-report chunker splits pages on
form feeds to remove each page's running header and footer, so a text without them is read as one long page.
"""
from __future__ import annotations

from procintel.debugrun import textcompare
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.intake import extract, ocr, process

FORM_FEED = "\x0c"


def run(ctx: StageContext) -> StageResult:
    way, has_pdf = ctx.meta["way"], ctx.meta.get("has_pdf", False)
    bank_text = ctx.path("bank.txt").read_text() if ctx.meta.get("bank_text") else None
    bank_pages = bank_text.split(FORM_FEED) if bank_text is not None else []

    ours, n_ocr = extract.pages_ocr(ctx.path("source.pdf"), "pdf") if has_pdf else ([], 0)
    ctx.checkpoint()

    if way == "corpus":
        to_chunk, joined = bank_text or "", "form feeds (the World Bank's text, as fetched reports are chunked)"
    else:
        to_chunk, joined = process.document_text(ours), "blank lines (intake.process.document_text, the upload path)"
    ctx.path("chunk_input.txt").write_text(to_chunk)

    n_pages = max(len(ours), len(bank_pages))
    per_page, whole, page_note = [None] * n_pages, None, None
    if ours and bank_text is not None:           # both texts exist: compare ours with the Bank's
        whole = round(textcompare.similarity(" ".join(ours), bank_text), 3)
        if len(bank_pages) > 1:                  # page by page only when the Bank's text has page breaks

            def each_page(done: int, total: int) -> None:
                ctx.checkpoint()
                ctx.progress(done, total, "comparing pages")

            per_page, _ = textcompare.page_similarity(ours, bank_pages, on_page=each_page)
        else:
            page_note = "the World Bank's text has no page breaks, so pages cannot be compared one by one"

    items = [{"page": i + 1,
              "ours": ours[i] if i < len(ours) else None,
              "world_bank": bank_pages[i] if i < len(bank_pages) else None,
              "similarity": per_page[i]}
             for i in range(n_pages)]
    return StageResult(
        params={
            "our extractor": "pypdf, page by page (intake.extract)",
            "OCR": f"{ocr.engine() or 'off'}, for pages under {extract.SCANNED_CHARS} characters",
            "text given to the chunker": "the World Bank's text" if way == "corpus" else "our extraction",
            "pages joined with": joined,
        },
        summary={
            "pages": len(items),
            "pages read by OCR": n_ocr,
            "characters to chunk": len(to_chunk),
            "pages the chunker sees": to_chunk.count(FORM_FEED) + 1 if to_chunk else 0,
            "similarity to the World Bank's text": whole,
            "page by page": page_note or ("compared" if whole is not None else "no World Bank text to compare with"),
        },
        items=items,
    )


STAGE = Stage("extract", "Text extraction", "document",
              "Turns each page into text and shows exactly what the chunker will be given.", run)
