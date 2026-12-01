"""Stage 9, Search index: the real retriever (answering.retrieve.Retriever) opened over this run's index, so that the
questions of part 2 search exactly this document, with keyword (BM25) and, when stage 7 made vectors, semantic search.
Building it here also proves the index is complete: a missing table or a vector for stale text shows up now.
"""
from __future__ import annotations

from procintel.answering import retrieve
from procintel.debugrun import searchindex
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.store import run_dir


def run(ctx: StageContext) -> StageResult:
    r = searchindex.open_retriever(run_dir(ctx.run_id))
    kinds: dict[str, int] = {}
    for rec in r.records:
        kinds[rec["kind"]] = kinds.get(rec["kind"], 0) + 1
    tagged = sum(1 for rec in r.records if rec["tag"])
    return StageResult(
        params={
            "keyword search": "BM25 (LlamaIndex BM25Retriever) over each passage's section and text",
            "semantic search": "vectors from stage 7, searched in memory" if r.vectors is not None
                               else "off (no vectors): keyword search only",
            "candidates per method": retrieve.POOL,
            "fusion": f"reciprocal rank fusion, k = {retrieve.RRF_K}",
            "weight of a table passage": retrieve.GRID_WEIGHT,
            "weight of a figure passage": retrieve.FIGURE_WEIGHT,
            "kinds searched": list(retrieve.KINDS),
        },
        summary={
            "passages indexed": len(r.records),
            "by kind": kinds,
            "with vectors": len(r.records) if r.vectors is not None else 0,
            "with a tag": tagged,
        },
    )


STAGE = Stage("index", "Search index", "document",
              "Opens the real retriever over this document only, ready for questions.", run)
