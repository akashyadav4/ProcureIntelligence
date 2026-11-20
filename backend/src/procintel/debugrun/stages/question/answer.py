"""Stage 15, Checked answer: what a user would see. Every sentence the model wrote (stage 14) is listed: those that
passed the app's checks (a valid citation, and support from the passage it cites, judged by the decision model or by
shared words) are kept with their citations; the others are shown as dropped, with the reason.

Without an answer model the app quotes the best sentences of the evidence instead (answer.extractive); that is what
this stage shows then.
"""
from __future__ import annotations

import json
import re

from procintel.answering import answer as ans
from procintel.debugrun.engine import Stage, StageContext, StageResult
from procintel.debugrun.stages.question.common import hits_by_id, retriever, seq


def _written(ctx: StageContext) -> list[dict]:
    """Every sentence in the model's reply, as it wrote it (stage 14's recorded reply)."""
    calls = ctx.output("model")
    if not calls:
        return []
    m = re.search(r"\{.*\}", calls[-1].get("reply") or "", re.S)
    try:
        sentences = json.loads(m.group(0))["sentences"] if m else []
    except (json.JSONDecodeError, KeyError, TypeError):
        return []
    return [s for s in sentences if isinstance(s, dict) and isinstance(s.get("text"), str)]


def _why_dropped(s: dict, n_passages: int, checker: str) -> str:
    valid = [c for c in s.get("citations") or [] if isinstance(c, int) and 1 <= c <= n_passages]
    if not valid:
        return "no valid citation: it names no passage that was given"
    return f"the passage it cites does not support it (checked by {checker})"


def run(ctx: StageContext) -> StageResult:
    r = retriever(ctx)
    hits = hits_by_id(r, ctx.meta["evidence_ids"])
    checker = "the decision model" if ctx.meta.get("use_decide") else "word overlap"
    kept = ctx.meta.get("answer_sentences")

    if kept is None and not _written(ctx):     # no model answer: the app's quoted-sentence fallback
        quoted = ans.extractive(ctx.meta["question_used"], hits, ans.idf(r), use_decide=ctx.meta.get("use_decide", False))
        items = [{"text": q["text"], "kept": True, "citations": [seq(hits[c].chunk_id) for c in q["citations"]],
                  "how": "quoted from the passage"} for q in quoted]
        return StageResult(params={"answer": "quoted sentences (no answer model)", "checked by": checker},
                           summary={"sentences": len(items)}, items=items)

    kept_texts = {s["text"] for s in kept or []}
    items = []
    for s in _written(ctx):
        text = s["text"].strip()
        english = (s.get("en") or "").strip()
        if text in kept_texts or english in kept_texts:
            cites = [seq(hits[c - 1].chunk_id) for c in s.get("citations") or [] if isinstance(c, int) and 1 <= c <= len(hits)]
            items.append({"text": english if english in kept_texts else text, "kept": True, "citations": cites})
        else:
            items.append({"text": text, "kept": False, "why": _why_dropped(s, len(hits), checker)})
    return StageResult(
        params={"checks": "a valid citation, and support from the cited passage", "checked by": checker,
                "support threshold": ans.DECIDE_MIN},
        summary={"sentences written": len(items), "kept": sum(1 for i in items if i["kept"]),
                 "dropped": sum(1 for i in items if not i["kept"]),
                 "note": None if any(i["kept"] for i in items) else
                 "no sentence stands: the app shows its fallback instead (what was searched, and the closest passages)"},
        items=items,
    )


STAGE = Stage("answer", "Checked answer", "question",
              "Keeps the sentences that cite a passage which supports them; shows the dropped ones and why.", run)
