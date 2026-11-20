"""Stage 5, Figures and charts: images found in the PDF (ingestion.figures) with the caption printed beside them, and,
when a vision model is configured, its short description of each (ingestion.figure_text).

What is kept for a chart is the image, its caption and the model's description of its kind, topic and shape; the
values plotted in it are not read. A figure with a caption or a description becomes a "figure" search passage.
The images are saved in the run's folder (figures/<n>.png) for the Debugging tab.
"""
from __future__ import annotations

from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.ingestion import figure_text, figures


def run(ctx: StageContext) -> StageResult:
    if not ctx.meta.get("has_pdf"):
        return StageResult(params={}, summary={"skipped": "no PDF to read figures from"})
    found = figures.figures(ctx.path("source.pdf"))
    describe = figure_text.configured()

    items = []
    for n, f in enumerate(found, 1):
        ctx.checkpoint()
        ctx.progress(n, len(found), "describing figures" if describe else "saving figures")
        ctx.path(f"figures/{n}.png").write_bytes(f.png)
        description, error = None, None
        if describe:
            try:
                description = figure_text.describe(f.png, f.caption)
            except Exception as e:             # one failed description must not lose the others
                error = f"{type(e).__name__}: {e}"
        items.append({"n": n, "page": f.page, "bbox": list(f.bbox), "caption": f.caption,
                      "description": description, "description_error": error,
                      "searched": bool(f.caption or description)})
    # the shape the chunk build reads (ingestion.doc_figures.for_chunks); None when nothing was found, as there
    ctx.remember(figs=[{"page": i["page"], "caption": i["caption"], "description": i["description"]} for i in items]
                 or None)

    return StageResult(
        params={
            "finder": f"embedded images of at least {figures.MIN_WIDTH} x {figures.MIN_HEIGHT} points, "
                      f"from page {figures.SKIP_PAGES + 1} (ingestion.figures)",
            "caption": f"a Figure / Chart / Map / Photo / Box line within {figures.CAPTION_REACH} points",
            "vision model": figure_text.model_name() if describe else "off (captions only)",
        },
        summary={
            "figures": len(found),
            "with a caption": sum(1 for f in found if f.caption),
            "described": sum(1 for i in items if i["description"]),
            "search passages": sum(1 for i in items if i["searched"]),
        },
        items=items,
    )


STAGE = Stage("figures", "Figures and charts", "document",
              "Cuts out charts, maps and photos with their captions; a vision model describes each when one is set.",
              run)
