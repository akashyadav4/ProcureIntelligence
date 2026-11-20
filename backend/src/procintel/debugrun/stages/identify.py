"""Stage 2, Identify: what kind of document this is, decided the way an upload is classified
(procintel.intake.classify: the title phrase first, then the decision model), and which chunker that selects.

The chunker follows the document type the pipeline would store: for a corpus report, the type in the documents table;
for an upload, the type intake.process.evidence_type gives (a completion report, an ISR or a restructuring paper; any
other kind would not join the evidence, and is cut with the completion-report chunker here so it can be inspected).
"""
from __future__ import annotations

from procintel.core import decide
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.ingestion import supervision
from procintel.intake import classify, process

OPENING_PAGES = 5   # enough pages to hold the classifier's opening (classify.OPENING characters)


def _opening(ctx: StageContext) -> str:
    """The text the classifier reads: the World Bank's text when there is one, else the PDF's first pages."""
    if ctx.path("bank.txt").exists() and ctx.meta.get("way") == "corpus":
        return ctx.path("bank.txt").read_text()[: classify.OPENING]
    from pypdf import PdfReader
    reader = PdfReader(str(ctx.path("source.pdf")))
    pages = [p.extract_text() or "" for p in reader.pages[:OPENING_PAGES]]
    return process.document_text(pages)[: classify.OPENING]


def _chunker(doc_type: str | None) -> str:
    return "ISR chunker (ingestion.isr_chunk)" if doc_type == supervision.ISR_TYPE \
        else "completion-report chunker (ingestion.chunk)"


def run(ctx: StageContext) -> StageResult:
    opening = _opening(ctx)
    found = classify.classify(opening)
    if ctx.meta.get("way") == "corpus":
        doc_type, why = ctx.meta.get("corpus_doc_type"), "the type stored for this report in the corpus"
    else:
        doc_type = process.evidence_type(found["type"], opening)
        why = ("the type an upload of this kind joins the evidence as" if doc_type
               else "not a kind that joins the evidence; cut with the completion-report chunker for inspection")
    ctx.remember(doc_type=doc_type, classified_as=found["type"])
    return StageResult(
        params={
            "opening read": f"first {classify.OPENING:,} characters",
            "title phrases": [t for t, _ in classify.KEYWORDS],
            "decision model": decide.api_base() or "off (title phrases only)",
            "minimum confidence": classify.MIN_CONFIDENCE,
        },
        summary={
            "classified as": found["type"],
            "confidence": found["confidence"],
            "decided by": found["method"],
            "document type used": doc_type,
            "why": why,
            "chunker": _chunker(doc_type),
        },
        items=[{"opening": opening, "scores": found["scores"]}],
    )


STAGE = Stage("identify", "Identify", "document",
              "Works out what the document is (ICR, ISR, other), which decides how it is cut into passages.", run)
