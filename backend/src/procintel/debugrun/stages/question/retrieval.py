"""Stage 11, Retrieval: for the question and each reworded query, what keyword search (BM25) and semantic search
(vectors) found on their own (Retriever.rankings), and what reciprocal rank fusion made of the two (Retriever.search,
the app's call). With reworded queries, the per-query results are fused again into one candidate list, as the app's
evidence step does (answer.fuse).
"""
from __future__ import annotations

from procintel.answering import answer, retrieve
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.stages.question.common import passage, retriever, seq

SHOWN = 20   # places shown of each method's own ranking (up to retrieve.POOL are fused)


def run(ctx: StageContext) -> StageResult:
    r = retriever(ctx)
    queries = [ctx.meta["question_used"]] + list(ctx.meta.get("rephrased") or [])
    items, per_query = [], []
    for q in queries:
        ctx.checkpoint()
        ranked = r.rankings(q)
        hits = r.search(q, k=answer.SEARCH_K)
        per_query.append(hits)
        items.append({
            "query": q,
            "bm25": [seq(c) for c in ranked.get("bm25", [])[:SHOWN]],
            "vector": [seq(c) for c in ranked.get("vector", [])[:SHOWN]] if "vector" in ranked else None,
            "fused": [passage(h, score=round(h.score, 5), via=h.via) for h in hits],
        })
    candidates = answer.fuse(per_query, answer.SEARCH_K) if len(per_query) > 1 else per_query[0]
    items.append({"query": None, "merged": [passage(h) for h in candidates]})
    ctx.remember(own_ids=[h.chunk_id for h in per_query[0]], candidate_ids=[h.chunk_id for h in candidates])
    return StageResult(
        params={
            "passages kept per query": answer.SEARCH_K,
            "candidates per method": retrieve.POOL,
            "fusion": f"reciprocal rank fusion, k = {retrieve.RRF_K}; table and figure passages weighted "
                      f"{retrieve.GRID_WEIGHT} and {retrieve.FIGURE_WEIGHT}",
            "semantic search": "on" if r.vectors is not None else "off (no vectors)",
        },
        summary={
            "queries": len(queries),
            "found by keyword (first query)": len(items[0]["bm25"]),
            "found by meaning (first query)": len(items[0]["vector"] or []),
            "candidates": len(candidates),
        },
        items=items,
    )


STAGE = Stage("retrieval", "Retrieval", "question",
              "Searches this document by keyword (BM25) and by meaning (vectors), and fuses the two rankings.", run)
