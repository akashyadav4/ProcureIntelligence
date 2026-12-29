"""Notes, tasks, artifacts, bookmarks, saved searches, the watch list and tags."""
from __future__ import annotations

from collections import Counter

from procintel.workspace import facts, store
from procintel.workspace.errors import Problem, invalid, no_data, unavailable
from procintel.workspace.models import ArtifactCreate, BookmarkCreate, NoteCreate, TaskCreate, WatchItemCreate


def _plan(user: str, plan_id: str | None) -> None:
    if plan_id and not any(p["id"] == plan_id for p in store.all_of("plan", user)):
        raise invalid("plan_id", "no such plan of yours")


def _assignee(user: str, assignee_id: str | None) -> dict:
    if assignee_id not in (None, user):
        raise no_data("assignee_id", "tasks cannot be shared yet: you can only assign a task to yourself")
    return {"id": user, "name": user}


def matches(item: dict, q: str | None, *keys: str) -> bool:
    return not q or any(q.lower() in str(item.get(k) or "").lower() for k in keys)


def add_note(user: str, data: NoteCreate) -> dict:
    if data.answer_id:
        raise no_data("answer_id", "saved answers are not available yet")
    _plan(user, data.plan_id)
    facts.check_project(data.project_id)
    if data.make_task:
        _assignee(user, data.make_task.assignee_id)     # refuse before anything is written
    note = store.create("note", user, {
        "title": data.title or data.body.strip().split("\n")[0][:80] or "Note", "body": data.body, "plan_id": data.plan_id,
        "project_id": data.project_id, "tags": data.tags, "task_id": None, "citations": [], "conversation_id": None})
    if data.make_task:
        task = add_task(user, TaskCreate(title=note["title"], note_id=note["id"], plan_id=data.plan_id,
                                         assignee_id=data.make_task.assignee_id, due_date=data.make_task.due_date))
        note = store.update("note", user, note["id"], {"task_id": task["id"]})
    return note


def change_note(user: str, note_id: str, changes: dict) -> dict:
    store.get("note", user, note_id)
    for field in ("title", "body", "tags"):
        if field in changes and changes[field] is None:
            raise invalid(field, "cannot be null")
    _plan(user, changes.get("plan_id"))
    return store.update("note", user, note_id, changes)


def remove_note(user: str, note_id: str) -> None:
    store.delete("note", user, note_id)
    for task in store.all_of("task", user):
        if task["note_id"] == note_id:
            store.update("task", user, task["id"], {"note_id": None})


def add_task(user: str, data: TaskCreate) -> dict:
    assignee = _assignee(user, data.assignee_id)
    _plan(user, data.plan_id)
    if data.note_id:
        store.get("note", user, data.note_id)
    return store.create("task", user, {"title": data.title, "status": "open", "assignee": assignee,
                                       "due_date": data.due_date.isoformat() if data.due_date else None,
                                       "note_id": data.note_id, "plan_id": data.plan_id})


def change_task(user: str, task_id: str, changes: dict) -> dict:
    store.get("task", user, task_id)
    for field in ("title", "status"):
        if field in changes and changes[field] is None:
            raise invalid(field, "cannot be null")
    if "assignee_id" in changes:
        changes["assignee"] = _assignee(user, changes.pop("assignee_id"))
    if changes.get("due_date"):
        changes["due_date"] = changes["due_date"].isoformat()
    return store.update("task", user, task_id, changes)


def add_artifact(user: str, data: ArtifactCreate) -> dict:
    if data.answer_id or data.block_id:
        raise no_data("answer_id", "saving a visual from an answer is not available until answers are")
    if data.kind not in ("text", "file"):
        raise no_data("kind", "only text and file artifacts can be saved: visuals from answers are not available yet")
    if data.kind == "text" and not data.text:
        raise invalid("text", "a text artifact needs text")
    if data.kind == "file" and not data.file_id:
        raise invalid("file_id", "upload the file first, then give its file_id")
    held = store.get("file", user, data.file_id, "file") if data.file_id else None
    _plan(user, data.plan_id)
    facts.check_project(data.project_id)
    return store.create("artifact", user, {
        "name": data.name, "kind": data.kind, "plan_id": data.plan_id, "project_id": data.project_id, "tags": data.tags,
        "content": None, "file_url": None, "text": data.text or held["name"], "file_id": data.file_id, "citations": []})


def _new(kind: str, user: str, key: tuple[str, str], body: dict) -> dict:
    with store.locked():
        if any((x["target_type"], x["target_id"]) == key for x in store.all_of(kind, user)):
            raise Problem(409, "already_saved", "You already saved this")
        return store.create(kind, user, body)


def add_bookmark(user: str, data: BookmarkCreate) -> dict:
    title = facts.title_of(data.target_type, data.target_id)
    return _new("bookmark", user, (data.target_type, data.target_id),
                {"target_type": data.target_type, "target_id": data.target_id, "title": title})


def add_watch(user: str, data: WatchItemCreate) -> dict:
    title = facts.title_of(data.target_type, data.target_id)
    return _new("watch_item", user, (data.target_type, data.target_id),
                {"target_type": data.target_type, "target_id": data.target_id, "title": title, "notify": data.notify,
                 "last_change": None, "last_changed_at": None})


WATCH_LIMITS = unavailable(("last_change", "Changes to watched records are not tracked yet, so no notice is sent."))


def tags(user: str) -> dict:
    counts = Counter(t for kind in ("note", "artifact") for item in store.all_of(kind, user) for t in set(item["tags"]))
    return {"items": [{"name": n, "item_count": c} for n, c in sorted(counts.items(), key=lambda x: (-x[1], x[0]))]}
