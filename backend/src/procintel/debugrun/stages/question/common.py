"""What the question stages share: the retriever over the run's index, passages as small dicts for the panels, and
recorded language-model calls in a form the panels show."""
from __future__ import annotations

from procintel.answering.retrieve import Hit, Retriever
from procintel.debugrun import searchindex
from procintel.debugrun.engine import StageContext
from procintel.debugrun.store import run_dir


def retriever(ctx: StageContext) -> Retriever:
    return searchindex.open_retriever(run_dir(ctx.run_id))


def seq(chunk_id: str) -> int:
    """The passage number shown everywhere in the tab (its place in stage 6's list)."""
    return int(chunk_id.split(":", 1)[1])


def passage(h: Hit, **extra) -> dict:
    """A hit as the panels show it."""
    return {"seq": seq(h.chunk_id), "section": h.section, "para": h.para, "kind": h.kind, "text": h.text, **extra}


def hits_by_id(r: Retriever, ids: list[str]) -> list[Hit]:
    """Passages again by id, in the given order (a later stage rebuilding an earlier stage's list)."""
    return [h for h in (r.passage(i) for i in ids) if h is not None]


def calls(recorded: list[dict]) -> list[dict]:
    """Recorded model calls (core.llm.record) as items: what was sent and what came back."""
    return [{"model": c["model"], "system": c["system"], "user": c["user"], "reply": c["reply"],
             "seconds": c["seconds"], "temperature": c["temperature"], "max_tokens": c["max_tokens"]} for c in recorded]
