"""Stage 13, Prompt to the LLM: exactly what the answer model is given, built by the app's own function
(answer.answer_prompt): the system prompt, then the evidence passages numbered from 1 and the question.
"""
from __future__ import annotations

from procintel.answering import answer
from procintel.core import llm
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.stages.question.common import hits_by_id, passage, retriever

CHARS_PER_TOKEN = 4   # a rough rule for English, only to give a sense of size


def run(ctx: StageContext) -> StageResult:
    hits = hits_by_id(retriever(ctx), ctx.meta["evidence_ids"])
    system, user = answer.answer_prompt(ctx.meta["question_used"], hits)
    size = len(system) + len(user)
    return StageResult(
        params={
            "model": llm.model_name() if llm.available() else "none",
            "temperature": llm.TEMPERATURE,
            "most tokens in the reply": llm.MAX_TOKENS,
            "system prompt": "answer (data/prompts or the default in procintel.prompts)",
        },
        summary={"passages given": len(hits), "characters": size, "about tokens": size // CHARS_PER_TOKEN,
                 "note": None if hits else "no evidence: the app answers with the closest passages instead"},
        items=[{"system": system, "user": user, "numbered": [passage(h, number=i + 1) for i, h in enumerate(hits)]}],
    )


STAGE = Stage("prompt", "Prompt to the LLM", "question",
              "Builds exactly what the answer model receives: instructions, numbered passages and the question.", run)
