"""Stage 7, Embedding: one vector per searched passage, made the way the real build makes them (core.embed.build:
the passage formatted with its section as the title, embedded by the configured model, truncated to its dimensions),
stored in the run's own index (procintel.debugrun.searchindex).

Without an embedding model the stage is skipped, and search runs on keywords (BM25) only, as the app does then.
"""
from __future__ import annotations

import os

import numpy as np

from procintel.core import embed
from procintel.debugrun import searchindex
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.store import run_dir

BATCH = 32   # passages per request to the embedding server; the run can pause between batches


def run(ctx: StageContext) -> StageResult:
    passages = [p for p in ctx.output("chunking") if p["searched"]]
    searchindex.write_passages(run_dir(ctx.run_id), passages, ctx.meta)
    if not embed.available():
        return StageResult(params={"model": "none configured"},
                           summary={"skipped": "no embedding model: search will use keywords (BM25) only"})

    model, dim = embed.model_name(), embed.dim()
    rows, items = [], []
    for start in range(0, len(passages), BATCH):
        ctx.checkpoint()
        ctx.progress(start, len(passages), "embedding passages")
        part = passages[start:start + BATCH]
        vecs = embed.embed([embed.format_document(p["text"], p["section"]) for p in part])
        for p, v in zip(part, vecs):
            rows.append((searchindex.chunk_id(p), model, dim, searchindex.text_hash(p), v.tolist()))
            items.append({"seq": p["seq"], "section": p["section"], "kind": p["kind"],
                          "norm": round(float(np.linalg.norm(v)), 4), "first_values": [round(float(x), 4) for x in v[:8]]})

    con = searchindex.connect(run_dir(ctx.run_id))
    try:
        con.execute(f"CREATE OR REPLACE TABLE {searchindex.VEC_TABLE} "
                    "(chunk_id VARCHAR, model VARCHAR, dim INTEGER, text_hash VARCHAR, vec FLOAT[])")
        if rows:
            con.executemany(f"INSERT INTO {searchindex.VEC_TABLE} VALUES (?, ?, ?, ?, ?)", rows)
    finally:
        con.close()

    return StageResult(
        params={"model": model, "dimensions": dim, "server": os.environ.get("PROCINTEL_EMBED_API_BASE") or "default",
                "passage format": "core.embed.format_document(text, section)", "batch": BATCH},
        summary={"passages embedded": len(rows), "dimensions": dim},
        items=items,
    )


STAGE = Stage("embedding", "Embedding", "document",
              "Turns every searched passage into a vector for semantic search, with the configured embedding model.",
              run)
