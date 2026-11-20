"""Stage 4, Tables: tables rebuilt from the PDF's ruling lines and character positions (ingestion.pdf_tables), the
same reader the pipeline uses for fetched reports and uploads.

Each table is kept with its page, caption, rows and its box on the page, so the Debugging tab can draw it over the page
picture and show the rows next to it: the check that the structure survived. A table becomes one or more search
passages ("grid" passages, cut by rows with the header repeated); in a completion report, tables on the first pages
(the data sheet) are left out of search, as the chunk build does.
"""
from __future__ import annotations

from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.ingestion import chunk, pdf_tables
from procintel.ingestion.wb_client import ICR_TYPE


def run(ctx: StageContext) -> StageResult:
    if not ctx.meta.get("has_pdf"):
        return StageResult(params={}, summary={"skipped": "no PDF to read tables from"})
    found = pdf_tables.tables(ctx.path("source.pdf"))
    skip = chunk.GRID_SKIP_PAGES if ctx.meta.get("doc_type") == ICR_TYPE else 0

    items = []
    for n, t in enumerate(found, 1):
        ctx.checkpoint()
        pieces = pdf_tables.pieces(t)
        items.append({
            "n": n, "page": t.page, "caption": t.caption, "bbox": list(t.bbox) if t.bbox else None,
            "rows": t.rows, "n_rows": len(t.rows) - 1, "n_cols": max((len(r) for r in t.rows), default=0),
            "markdown": t.markdown, "passages": len(pieces), "searched": t.page > skip,
        })
    # the shape the chunk build reads (ingestion.doc_tables.for_chunks); None when nothing was found, as there
    ctx.remember(grids=[{"page": t.page, "caption": t.caption, "markdown": t.markdown} for t in found] or None)

    return StageResult(
        params={
            "reader": "pdfplumber find_tables (ingestion.pdf_tables)",
            "passage size limit": f"{pdf_tables.MAX_CHARS:,} characters, header row repeated in every piece",
            "pages left out of search": f"1 to {skip} (the completion report's data sheet)" if skip else "none",
        },
        summary={
            "tables": len(found),
            "pages with tables": len({t.page for t in found}),
            "search passages": sum(i["passages"] for i in items if i["searched"]),
            "without a caption": sum(1 for t in found if not t.caption),
        },
        items=items,
    )


STAGE = Stage("tables", "Tables", "document",
              "Rebuilds tables from the PDF's layout, as rows and columns, with their place on the page.", run)
