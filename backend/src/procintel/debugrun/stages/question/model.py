"""Stage 14, LLM: the answer model writes its answer from the prompt of stage 13 (answer.generative, the app's call,
which also checks each sentence). The call is recorded, so the panel shows the reply exactly as the model wrote it,
before any check. Without an answer model the stage is skipped; stage 15 then shows the app's fallback.
"""
from __future__ import annotations

from procintel.answering import answer
from procintel.core import llm
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.stages.question.common import calls, hits_by_id, retriever


def run(ctx: StageContext) -> StageResult:
    if not llm.available():
        return StageResult(params={"model": "none"},
                           summary={"skipped": "no answer model: the answer is quoted sentences (stage 15)"})
    hits = hits_by_id(retriever(ctx), ctx.meta["evidence_ids"])
    if not hits:
        return StageResult(params={"model": llm.model_name()}, summary={"skipped": "no evidence passages to answer from"})
    with llm.record() as recorded:
        sentences, dropped = answer.generative(ctx.meta["question_used"], hits, ctx.meta.get("use_decide", False))
    ctx.remember(answer_sentences=sentences, answer_dropped=dropped)
    reply = recorded[-1]["reply"] if recorded else ""
    return StageResult(
        params={"model": llm.model_name(), "temperature": llm.TEMPERATURE, "most tokens": llm.MAX_TOKENS},
        summary={"seconds": recorded[-1]["seconds"] if recorded else None, "reply characters": len(reply),
                 "usable reply": sentences is not None},
        items=calls(recorded),
    )


STAGE = Stage("model", "LLM", "question",
              "The answer model writes the answer; its reply is shown exactly as written, before any check.", run)
