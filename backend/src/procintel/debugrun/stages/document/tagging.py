"""Stage 8, Tagging: what kind of procurement or implementation problem each passage describes, in the pipeline's two
steps, run here on this document's text passages:

  1. the decision model picks one of the problem types for every text passage, with a probability for each option
     (ingestion.tag.tag_text, the question and options in ingestion.tag);
  2. for the passages it did not mark "none of these", a language model is asked whether a problem really happened in
     the project, and which kind (ingestion.problem_tag.classify). This runs as a background job in the pipeline, so it
     uses the batch model when one is set (core.llm.use_batch), as here.

Every call of step 2 is recorded (core.llm.record): the panel shows the exact question put to the model and its reply.
The tags are stored in the run's index, where the retriever reads them (procintel.debugrun.searchindex).
"""
from __future__ import annotations

import json

from procintel.core import decide, llm
from procintel.debugrun import searchindex
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.store import run_dir
from procintel.ingestion import problem_tag, tag


def _tag_all(ctx: StageContext, passages: list[dict]) -> dict[int, dict[str, float]]:
    """Step 1: seq -> every option's probability, from the decision model."""
    probs = {}
    for i, p in enumerate(passages):
        ctx.checkpoint()
        ctx.progress(i, len(passages), "decision model: tagging passages")
        probs[p["seq"]] = tag.tag_text(p["text"])
    return probs


def _check_problems(ctx: StageContext, passages: list[dict]) -> dict[int, dict]:
    """Step 2: seq -> {problem, kind, calls} for the passages step 1 tagged as describing a problem."""
    out = {}
    with llm.use_batch():
        for i, p in enumerate(passages):
            ctx.checkpoint()
            ctx.progress(i, len(passages), "language model: is a problem described?")
            with llm.record() as calls:
                try:
                    problem, kind = problem_tag.classify(p["text"])
                    out[p["seq"]] = {"problem": problem, "kind": kind, "error": None}
                except Exception as e:      # one unusable reply leaves that passage unchecked, as in the pipeline
                    out[p["seq"]] = {"problem": None, "kind": None, "error": f"{type(e).__name__}: {e}"}
            out[p["seq"]]["calls"] = calls
    return out


def _store(ctx: StageContext, passages: list[dict], probs: dict, checks: dict, tag_model: str, check_model: str) -> None:
    con = searchindex.connect(run_dir(ctx.run_id))
    try:
        con.execute("CREATE OR REPLACE TABLE chunk_tag (chunk_id VARCHAR, model VARCHAR, text_hash VARCHAR, tag VARCHAR, "
                    "confidence DOUBLE, probs JSON)")
        con.execute("CREATE OR REPLACE TABLE chunk_problem (chunk_id VARCHAR, model VARCHAR, text_hash VARCHAR, "
                    "problem BOOLEAN, kind VARCHAR)")
        for p in passages:
            pr = probs.get(p["seq"])
            if pr:
                best = max(pr, key=pr.get)
                con.execute("INSERT INTO chunk_tag VALUES (?, ?, ?, ?, ?, ?)",
                            [searchindex.chunk_id(p), tag_model, searchindex.text_hash(p), best, pr[best], json.dumps(pr)])
            c = checks.get(p["seq"])
            if c and c["problem"] is not None:
                con.execute("INSERT INTO chunk_problem VALUES (?, ?, ?, ?, ?)",
                            [searchindex.chunk_id(p), check_model, searchindex.text_hash(p), c["problem"], c["kind"]])
    finally:
        con.close()


def run(ctx: StageContext) -> StageResult:
    if not decide.available():
        return StageResult(params={"decision model": "off"},
                           summary={"skipped": "no decision model: passages are not tagged, as in the app"})
    passages = [p for p in ctx.output("chunking") if p["kind"] == "text"]   # the pipeline tags text passages only
    probs = _tag_all(ctx, passages)
    flagged = [p for p in passages if max(probs[p["seq"]], key=probs[p["seq"]].get) != tag.NONE]
    with llm.use_batch():
        check_model = llm.model_name() if llm.available() else None
    checks = _check_problems(ctx, flagged) if check_model else {}
    _store(ctx, passages, probs, checks, tag.model_id(), check_model or "")

    items = []
    for p in passages:
        pr = probs[p["seq"]]
        best = max(pr, key=pr.get)
        items.append({"seq": p["seq"], "section": p["section"], "para": p["para"], "text": p["text"],
                      "tag": best, "confidence": round(pr[best], 3),
                      "probs": {k: round(v, 3) for k, v in sorted(pr.items(), key=lambda kv: -kv[1])},
                      "check": checks.get(p["seq"])})
    described = sum(1 for c in checks.values() if c["problem"])
    return StageResult(
        params={
            "decision model": decide.api_base(), "question (step 1)": tag.QUESTION, "options": tag.TAGS,
            "step 2 model": check_model or "off (no language model)",
            "step 2 asked of": "passages step 1 did not mark \"none of these\"",
        },
        summary={
            "text passages tagged": len(passages),
            "tagged as a problem (step 1)": len(flagged),
            "problem confirmed (step 2)": described,
            "step 2 failures": sum(1 for c in checks.values() if c["error"]),
        },
        items=items,
    )


STAGE = Stage("tagging", "Tagging", "document",
              "Tags each passage with a problem type (decision model), then checks the problem ones with a language model.",
              run)
