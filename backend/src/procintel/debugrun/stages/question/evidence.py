"""Stage 12, Evidence check: which retrieved passages count as evidence for the question, decided as the app decides
(answer.gather_evidence: the answer model picks them when the evidence gate is on, otherwise the decision model judges
each, otherwise shared words), then, when too little is found, a second search with other wording
(answer.second_search). The model calls are recorded; passages not kept are listed as rejected.
"""
from __future__ import annotations

from procintel.answering import answer
from procintel.core import decide, llm
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.stages.question.common import calls, hits_by_id, passage, retriever

HOW = {"llm": "the answer model chose them (evidence gate)", "decision": "the decision model judged each passage",
       "terms": "shared words with the question (no model available)"}


def run(ctx: StageContext) -> StageResult:
    r = retriever(ctx)
    question = ctx.meta["question_used"]
    own = hits_by_id(r, ctx.meta["own_ids"])
    candidates = hits_by_id(r, ctx.meta["candidate_ids"])
    rephrased = ctx.meta.get("rephrased") or None
    with llm.record() as recorded:
        hits, judged_by = answer.gather_evidence(r, question, own, rephrased)
        second = None
        if answer.needs_second_search(rephrased, hits, judged_by):
            ctx.checkpoint()
            hits, judged_by, second = answer.second_search(r, question, hits, judged_by)
    kept = {h.chunk_id for h in hits}
    use_decide = judged_by in ("llm", "decision") and decide.available()
    ctx.remember(evidence_ids=[h.chunk_id for h in hits], judged_by=judged_by, use_decide=use_decide)
    items = ([{"kept": True, **passage(h)} for h in hits]
             + [{"kept": False, **passage(h)} for h in candidates if h.chunk_id not in kept])
    return StageResult(
        params={
            "evidence gate (answer model picks)": "on" if answer.LLM_GATE else "off",
            "decision threshold": answer.DECIDE_MIN,
            "most passages kept": answer.MAX_PASSAGES,
            "second search below": f"{answer.MIN_EVIDENCE} passages",
        },
        summary={
            "kept": len(hits), "rejected": len(items) - len(hits), "decided by": HOW.get(judged_by, judged_by),
            "second search": second or "not needed",
            "sentences will be checked by": "the decision model" if use_decide else "word overlap",
        },
        items=items + [{"calls": calls(recorded)}],
    )


STAGE = Stage("evidence", "Evidence check", "question",
              "Keeps only the retrieved passages that help answer the question; the rest are shown as rejected.", run)
