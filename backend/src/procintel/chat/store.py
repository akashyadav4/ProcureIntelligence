"""Saved chats, their messages and the evidence behind answers. Kept with the other things a user saves."""
from __future__ import annotations

from procintel.workspace import store
from procintel.workspace.errors import not_found

CHECKS = ["The answer cites the records it was written from.",
          "The figures in the answer were not checked one by one against those records."]
TITLE_CHARS = 80


def conversation(record: dict) -> dict:
    return {"id": record["id"], "title": record["title"], "updated_at": record["updated_at"]}


def create(user: str) -> dict:
    return conversation(store.create("conversation", user, {"title": "New chat"}))


def listing(user: str, cursor: str | None, limit: int) -> dict:
    return store.page([conversation(c) for c in store.all_of("conversation", user)], cursor, limit)


def get(user: str, conversation_id: str) -> dict:
    return store.get("conversation", user, conversation_id)


def messages(user: str, conversation_id: str) -> list[dict]:
    mine = [m for m in store.all_of("chat_message", user) if m["conversation_id"] == conversation_id]
    mine.sort(key=lambda m: (m["created_at"], m["role"] != "user"))
    return [message(m) for m in mine]


def message(record: dict) -> dict:
    return {"id": record["id"], "role": record["role"], "text": record["text"], "answer": record.get("answer"),
            "feedback": record.get("feedback"), "created_at": record["created_at"]}


def _table(rows: list[dict]) -> dict:
    keys = list(rows[0])
    columns = [{"key": k, "label": k.replace("_", " ").capitalize(),
                "type": "number" if all(isinstance(r[k], (int, float)) or r[k] is None for r in rows) else "string"}
               for k in keys]
    return {"columns": columns, "rows": rows, "total_rows": len(rows), "truncated": False}


def blocks(output: str, result: dict) -> tuple[list[dict], str | None]:
    """The table or chart asked for, built from the rows of the last lookup, never from the model's text."""
    if output in ("auto", "text"):
        return [], None
    rows = result["rows"]
    if output == "map":
        return [], "Maps are not available in chat yet. The Explore page shows places on a map."
    if not rows:
        return [], f"No rows were found to make a {output} from."
    block = {"id": "blk_1", "title": "Records used", "citation_numbers": [c["number"] for c in result["citations"]],
             "description": f"{len(rows)} rows from the records used in the answer.", "data": _table(rows)}
    if output == "table":
        return [{**block, "type": "table"}], None
    if "value_usd" not in rows[0] or next(iter(rows[0])) == "value_usd":
        return [{**block, "type": "table"}], "A chart needs grouped totals, so the rows are shown as a table."
    return [{**block, "type": "chart", "chart_type": "bar", "x": next(iter(rows[0])), "y": ["value_usd"]}], None


def save_turn(user: str, conversation_id: str, question: str, output: str, language: str, result: dict) -> dict:
    """Stores the question and its answer together, so a failed answer leaves no half chat."""
    with store.locked():
        current = get(user, conversation_id)
        claim = None
        if result["status"] == "answered":
            claim = store.create("claim", user, {"citations": result["citations"], "checks": CHECKS,
                                                 "reason": f"Written by the model from {result['lookups']} lookup(s) on the "
                                                           "loaded records."})["id"]
        made, note = blocks(output, result) if result["status"] == "answered" else ([], None)
        store.create("chat_message", user, {"conversation_id": conversation_id, "role": "user", "text": question})
        answer = {"status": result["status"], "text": result["text"], "language": language, "citations": result["citations"],
                  "claim_id": claim, "blocks": made, "output_note": note, "follow_ups": []}
        saved = store.create("chat_message", user, {"conversation_id": conversation_id, "role": "assistant",
                                                    "text": result["text"], "answer": answer})
        answer["id"] = saved["id"]
        saved = store.update("chat_message", user, saved["id"], {"answer": answer})
        title = current["title"]
        if title == "New chat":
            title = " ".join(question.split())[:TITLE_CHARS]
        store.update("conversation", user, conversation_id, {"title": title})
    return message(saved)


def feedback(user: str, message_id: str, value: str, comment: str | None) -> None:
    record = store.get("chat_message", user, message_id, "answer")
    if record["role"] != "assistant":
        raise not_found("answer")
    store.update("chat_message", user, message_id, {"feedback": value, "comment": comment})


def evidence(user: str, claim_id: str) -> dict:
    record = store.get("claim", user, claim_id, "evidence")
    return {"id": record["id"], "reason": record["reason"], "checks": record["checks"], "citations": record["citations"]}


