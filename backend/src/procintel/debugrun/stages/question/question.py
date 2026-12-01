"""Stage 10, Question: the question as the app prepares it before searching. When those steps are on, the answer
model first rewrites an unclear question (answer.clarify, setting CLARIFY) and words it the way the reports do
(answer.reformulate, setting VOCAB_STEP: up to three extra search queries). Each call is recorded, so the panel shows
what the model was asked and what it replied.
"""
from __future__ import annotations

from procintel.answering import answer
from procintel.core import llm
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.stages.question.common import calls


def run(ctx: StageContext) -> StageResult:
    asked = ctx.meta["question"]
    clarified, rephrased = None, []
    with llm.record() as recorded:
        if answer.CLARIFY and llm.available():
            try:
                clarified = answer.clarify(asked)
            except Exception:   # model down: the question as typed, as in the app
                clarified = None
        used = clarified or asked
        if answer.VOCAB_STEP and llm.available():
            try:
                rephrased = answer.reformulate(used)
            except Exception:   # model down: search with the question only, as in the app
                rephrased = []
    ctx.remember(question_used=used, rephrased=rephrased)
    return StageResult(
        params={
            "clarify an unclear question (CLARIFY)": "on" if answer.CLARIFY else "off",
            "reword in the reports' vocabulary (VOCAB_STEP)": "on" if answer.VOCAB_STEP else "off",
            "model": llm.model_name() if llm.available() else "none: the question is searched as typed",
        },
        summary={"asked": asked, "searched as": used, "reworded queries": rephrased or "none"},
        items=calls(recorded),
    )


STAGE = Stage("question", "Question", "question",
              "Prepares the question the way the app does: clarified when unclear, reworded in the reports' words.", run)
