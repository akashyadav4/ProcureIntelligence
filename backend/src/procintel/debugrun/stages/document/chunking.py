"""Stage 6, Chunking: the passages search will use, cut exactly as the chunk build cuts one document
(ingestion.chunk.chunks_for: the ISR chunker or the completion-report chunker by document type, tables from the PDF in
place of flattened table text, figures with text added), then, when the pipeline uses it, the semantic re-split
(ingestion.semantic_chunk: over-long paragraphs cut where the topic shifts, using the embedding model).

Each passage is placed on the page where it starts (by finding its first words in the page texts of stage 3), so the
Debugging tab can show the passages page by page. Table and figure passages carry their page in their anchor ("p.27").

The working tables (the passages, the re-split, the sentence-vector cache) live in the run's work.duckdb, apart from
run.duckdb, so the long embedding calls never hold up the panels reading the run.
"""
from __future__ import annotations

import re
import statistics

import duckdb

from procintel.core import db, embed
from procintel.debugrun import textcompare
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.ingestion import chunk, semantic_chunk, supervision

DOC_ID = "debug"        # the one document in a run's working tables
LOCATE_WORDS = 8        # a passage is found on a page by its first this-many words
_PAGE_ANCHOR = re.compile(r"^p\.(\d+)$")


def _semantic_setting() -> tuple[bool, str]:
    """Whether the real pipeline re-splits passages semantically, read from its settings (read-only)."""
    con = db.connect(read_only=True)
    try:
        on = semantic_chunk.active(con)
    finally:
        con.close()
    if not on:
        return False, "off: the pipeline uses the size chunker only"
    if not embed.available():
        return False, "on in the pipeline, but the embedding model is not configured here: skipped"
    return True, f"on: over-long paragraphs re-split at topic shifts ({embed.model_name()})"


def _resplit(ctx: StageContext, cuts: list[chunk.Chunk]) -> tuple[list[dict], str]:
    """The passages after the semantic re-split, in the run's work database; returns (rows, the build's summary)."""
    con = duckdb.connect(str(ctx.path("work.duckdb")))
    try:
        rows = [{"chunk_id": f"{DOC_ID}:{i}", "doc_id": DOC_ID, "seq": i, "section": c.section, "para": c.para,
                 "kind": c.kind, "text": c.text, "n_chars": len(c.text)} for i, c in enumerate(cuts)]
        con.execute("CREATE OR REPLACE TABLE chunk (chunk_id VARCHAR, doc_id VARCHAR, seq INTEGER, section VARCHAR, "
                    "para VARCHAR, kind VARCHAR, text VARCHAR, n_chars INTEGER)")
        con.executemany("INSERT INTO chunk VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [list(r.values()) for r in rows])
        note = semantic_chunk.write_table(con, "chunk_semantic", "chunk_parent")
        parents: dict[str, list[str]] = {}
        for cid, parent in con.execute("SELECT chunk_id, parent_id FROM chunk_parent").fetchall():
            parents.setdefault(cid, []).append(parent)
        out = [{"section": s, "para": p, "kind": k, "text": t, "parents": parents.get(cid)}
               for cid, s, p, k, t in con.execute(
                   "SELECT chunk_id, section, para, kind, text FROM chunk_semantic ORDER BY seq").fetchall()]
        return out, note
    finally:
        con.close()


def _page_texts(ctx: StageContext) -> list[str]:
    """Page texts to find passages in (stage 3): the text the passages were cut from (the World Bank's for a corpus
    report, ours for an upload), unless it has no page breaks; then ours from the PDF, which always has its pages.
    Passages are found by their words, so the two texts' different spacing does not matter."""
    pages = ctx.output("extract")
    side = "world_bank" if ctx.meta["way"] == "corpus" else "ours"
    if sum(1 for p in pages if p.get(side)) <= 1:
        side = "ours"
    return [p.get(side) or "" for p in pages]


def _locate(passages: list[dict], pages: list[str]) -> None:
    """Set each passage's "page": the anchor's page for tables and figures, else the first page holding its first
    words, searching forward from the previous passage's page (passages follow the document's order)."""
    norm = [" ".join(textcompare.words(p)) for p in pages]
    last = 0
    for p in passages:
        m = _PAGE_ANCHOR.match(p.get("para") or "")
        if m:
            p["page"] = int(m.group(1))
            continue
        key = " ".join(textcompare.words(p["text"])[:LOCATE_WORDS])
        hit = next((i for i in list(range(last, len(norm))) + list(range(0, last)) if key and key in norm[i]), None)
        p["page"] = hit + 1 if hit is not None else None
        if hit is not None:
            last = hit


def run(ctx: StageContext) -> StageResult:
    text = ctx.path("chunk_input.txt").read_text()
    doc_type = ctx.meta.get("doc_type")
    cuts = chunk.chunks_for(doc_type, text, ctx.meta.get("grids"), ctx.meta.get("figs"))
    ctx.checkpoint()

    semantic, semantic_note = _semantic_setting()
    if semantic:
        ctx.progress(0, 1, "semantic re-split (embedding sentences)")
        passages, build_note = _resplit(ctx, cuts)
        semantic_note = f"{semantic_note}; {build_note}"
    else:
        passages = [{"section": c.section, "para": c.para, "kind": c.kind, "text": c.text, "parents": None}
                    for c in cuts]
    ctx.checkpoint()

    _locate(passages, _page_texts(ctx))
    for seq, p in enumerate(passages):
        p.update(seq=seq, n_chars=len(p["text"]), searched=p["kind"] != "table")
    sizes = [p["n_chars"] for p in passages if p["searched"]]
    kinds: dict[str, int] = {}
    for p in passages:
        kinds[p["kind"]] = kinds.get(p["kind"], 0) + 1

    return StageResult(
        params={
            "chunker": "ISR chunker (ingestion.isr_chunk)" if doc_type == supervision.ISR_TYPE
                       else "completion-report chunker (ingestion.chunk)",
            "document type": doc_type,
            "passage size limit": f"{chunk.MAX_CHARS:,} characters",
            "sections left out": chunk.SKIP_SECTIONS.pattern if doc_type != supervision.ISR_TYPE
                                 else "ISR: only sections 3, 4 and 5 are kept",
            "semantic re-split": semantic_note,
        },
        summary={
            "passages": len(passages),
            "by kind": kinds,
            "searched": len(sizes),
            "size (min / median / max)": [min(sizes), int(statistics.median(sizes)), max(sizes)] if sizes else None,
            "not placed on a page": sum(1 for p in passages if p["page"] is None),
        },
        items=passages,
    )


STAGE = Stage("chunking", "Chunking", "document",
              "Cuts the text, tables and figures into the passages search will use, and places each on its page.",
              run)
