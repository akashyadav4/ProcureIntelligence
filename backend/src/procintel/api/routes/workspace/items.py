"""Notes, tasks, tags, artifacts, bookmarks, saved searches and the watch list."""
from __future__ import annotations

from typing import Literal

from fastapi import Query, Request, Response

from procintel.api.routes.workspace.base import Cursor, Limit, router as make, user
from procintel.workspace import items, store
from procintel.workspace.models import (ArtifactCreate, BookmarkCreate, NoteCreate, NoteUpdate, SavedSearchCreate, TaskCreate,
                                        TaskUpdate, WatchItemCreate, WatchItemUpdate)

router = make("workspace: notes and saved items")


@router.get("/workspace/notes", summary="Notes", description="**Who:** planner.")
def notes(request: Request, plan_id: str | None = None, tag: str | None = None, q: str | None = Query(None, max_length=200),
          cursor: str | None = Cursor, limit: int = Limit):
    found = [n for n in store.all_of("note", user(request)) if (not plan_id or n["plan_id"] == plan_id)
             and (not tag or tag in n["tags"]) and items.matches(n, q, "title", "body")]
    return store.page(found, cursor, limit)


@router.post("/workspace/notes", status_code=201, summary="Add a note", description="**Who:** planner.")
def add_note(request: Request, body: NoteCreate):
    return items.add_note(user(request), body)


@router.get("/workspace/notes/{note_id}", summary="One note", description="**Who:** planner.")
def get_note(request: Request, note_id: str):
    return store.get("note", user(request), note_id)


@router.patch("/workspace/notes/{note_id}", summary="Edit a note", description="**Who:** planner.")
def change_note(request: Request, note_id: str, body: NoteUpdate):
    return items.change_note(user(request), note_id, body.model_dump(exclude_unset=True))


@router.delete("/workspace/notes/{note_id}", status_code=204, summary="Delete a note", description="**Who:** planner.")
def delete_note(request: Request, note_id: str):
    items.remove_note(user(request), note_id)
    return Response(status_code=204)


@router.get("/workspace/tasks", summary="Tasks", description="**Who:** planner.")
def tasks(request: Request, status: Literal["open", "done"] | None = None, plan_id: str | None = None,
          cursor: str | None = Cursor, limit: int = Limit):
    found = [t for t in store.all_of("task", user(request))
             if (not status or t["status"] == status) and (not plan_id or t["plan_id"] == plan_id)]
    return store.page(found, cursor, limit)


@router.post("/workspace/tasks", status_code=201, summary="Add a task", description="**Who:** planner.")
def add_task(request: Request, body: TaskCreate):
    return items.add_task(user(request), body)


@router.get("/workspace/tasks/{task_id}", summary="One task", description="**Who:** planner.")
def get_task(request: Request, task_id: str):
    return store.get("task", user(request), task_id)


@router.patch("/workspace/tasks/{task_id}", summary="Edit a task", description="**Who:** planner.")
def change_task(request: Request, task_id: str, body: TaskUpdate):
    return items.change_task(user(request), task_id, body.model_dump(exclude_unset=True))


@router.delete("/workspace/tasks/{task_id}", status_code=204, summary="Delete a task", description="**Who:** planner.")
def delete_task(request: Request, task_id: str):
    store.delete("task", user(request), task_id)
    return Response(status_code=204)


@router.get("/workspace/artifacts", summary="Artifacts", description="**Who:** planner.")
def artifacts(request: Request, plan_id: str | None = None, tag: str | None = None, q: str | None = Query(None, max_length=200),
              cursor: str | None = Cursor, limit: int = Limit):
    found = [a for a in store.all_of("artifact", user(request)) if (not plan_id or a["plan_id"] == plan_id)
             and (not tag or tag in a["tags"]) and items.matches(a, q, "name", "text")]
    return store.page(found, cursor, limit)


@router.post("/workspace/artifacts", status_code=201, summary="Add an artifact", description="**Who:** planner.")
def add_artifact(request: Request, body: ArtifactCreate):
    return items.add_artifact(user(request), body)


@router.get("/workspace/artifacts/{artifact_id}", summary="One artifact", description="**Who:** planner.")
def get_artifact(request: Request, artifact_id: str):
    return store.get("artifact", user(request), artifact_id)


@router.delete("/workspace/artifacts/{artifact_id}", status_code=204, summary="Delete a artifact", description="**Who:** planner.")
def delete_artifact(request: Request, artifact_id: str):
    store.delete("artifact", user(request), artifact_id)
    return Response(status_code=204)


@router.get("/workspace/bookmarks", summary="Bookmarks", description="**Who:** planner.")
def bookmarks(request: Request, cursor: str | None = Cursor, limit: int = Limit):
    return store.page(store.all_of("bookmark", user(request)), cursor, limit)


@router.post("/workspace/bookmarks", status_code=201, summary="Add a bookmark", description="**Who:** planner.")
def add_bookmark(request: Request, body: BookmarkCreate):
    return items.add_bookmark(user(request), body)


@router.delete("/workspace/bookmarks/{bookmark_id}", status_code=204, summary="Delete a bookmark", description="**Who:** planner.")
def delete_bookmark(request: Request, bookmark_id: str):
    store.delete("bookmark", user(request), bookmark_id)
    return Response(status_code=204)


@router.get("/workspace/saved-searches", summary="Saved searches", description="**Who:** planner.")
def saved_searches(request: Request, cursor: str | None = Cursor, limit: int = Limit):
    return store.page(store.all_of("saved_search", user(request)), cursor, limit)


@router.post("/workspace/saved-searches", status_code=201, summary="Add a saved search", description="**Who:** planner.")
def add_saved_search(request: Request, body: SavedSearchCreate):
    return store.create("saved_search", user(request), body.model_dump())


@router.delete("/workspace/saved-searches/{saved_search_id}", status_code=204, summary="Delete a saved search", description="**Who:** planner.")
def delete_saved_search(request: Request, saved_search_id: str):
    store.delete("saved_search", user(request), saved_search_id)
    return Response(status_code=204)


@router.get("/workspace/watch-list", summary="Watched items", description="**Who:** planner.")
def watch_list(request: Request, cursor: str | None = Cursor, limit: int = Limit):
    return {**store.page(store.all_of("watch_item", user(request)), cursor, limit), "unavailable": items.WATCH_LIMITS}


@router.post("/workspace/watch-list", status_code=201, summary="Watch a record", description="**Who:** planner.")
def add_watch(request: Request, body: WatchItemCreate):
    return items.add_watch(user(request), body)


@router.patch("/workspace/watch-list/{watch_item_id}", summary="Edit a watched item", description="**Who:** planner.")
def change_watch(request: Request, watch_item_id: str, body: WatchItemUpdate):
    store.get("watch_item", user(request), watch_item_id)
    return store.update("watch_item", user(request), watch_item_id, body.model_dump())


@router.delete("/workspace/watch-list/{watch_item_id}", status_code=204, summary="Delete a watched item", description="**Who:** planner.")
def delete_watch_item(request: Request, watch_item_id: str):
    store.delete("watch_item", user(request), watch_item_id)
    return Response(status_code=204)


@router.get("/workspace/tags", summary="Tags and how often each is used", description="**Who:** planner.")
def tags(request: Request):
    return items.tags(user(request))
