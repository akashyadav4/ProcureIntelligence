"""The target architecture: PRISM at the end state, from docs/data/target-architecture.yaml, for the Data layer's Target
diagram.

The file holds `about` (title, outcomes, stakeholders, platform), the layers (columns left to right; a layer with
`band: true` is drawn as a row underneath), the parts and the arrows between them. Every part has a status:

    have      exists and works today in this backend (maybe not yet where the end state puts it)
    partial   some of it exists
    missing   not built

and says what exists `today` and what is `missing` for the end state.

load() reads and checks the file; describe() adds counts per status, a version (hash of the file) and the live intake
switch (when intake is off, sources and connectors are marked paused). save() is the portal's edit mode: it takes the
edited parts and arrows, refuses them unless every check passes and the file has not changed since the editor read it
(the version), keeps the previous file as a backup and writes the new one in one step.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

import yaml

from procintel.core import intake, paths

TARGET_FILE = paths.ROOT / "docs" / "data" / "target-architecture.yaml"
BACKUP_FILE = paths.DATA_DIR / "target-architecture.backup.yaml"
STATUSES = ("have", "partial", "missing")
NODE_FIELDS = ("id", "layer", "label", "status", "detail", "today", "missing", "items", "doc")
EDGE_FIELDS = ("from", "to", "label")
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
MAX_TEXT = 600

HEADER = """\
# PRISM at the end state, drawn by the admin portal's Data layer > Target tab (GET /data/target).
# Every part has a status (have: exists today; partial: some of it exists; missing: not built) and says what exists
# today and what the end state still needs. Edited here or in the portal's edit mode (which rewrites this file:
# keep notes in the parts' text, not in comments). A save is checked first; a broken file is refused.
"""


class Conflict(Exception):
    """The file changed since the editor read it."""


def version_of(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:12]


def validate(doc: dict) -> dict:
    """Raise ValueError naming every problem: a part needs a unique id, a known layer and status and a label; text
    fields are short strings; a document link must name a file in the repository; an arrow joins two known, different
    parts, once."""
    layers = [l["id"] for l in doc.get("layers", [])]
    ids: set[str] = set()
    problems = []
    for n in doc.get("nodes", []):
        nid = n.get("id")
        if not isinstance(nid, str) or not ID.match(nid):
            problems.append(f"part {nid!r}: an id is lower-case letters, digits and dashes")
        if nid in ids:
            problems.append(f"part {nid} is defined twice")
        ids.add(nid)
        extra = set(n) - set(NODE_FIELDS)
        if extra:
            problems.append(f"part {nid}: unknown field(s) {', '.join(sorted(extra))}")
        if n.get("layer") not in layers:
            problems.append(f"part {nid}: unknown layer {n.get('layer')!r}")
        if n.get("status") not in STATUSES:
            problems.append(f"part {nid}: status must be one of {', '.join(STATUSES)}")
        if not str(n.get("label") or "").strip():
            problems.append(f"part {nid}: a name is needed")
        for f in ("label", "detail", "today", "missing", "doc"):
            v = n.get(f)
            if v is not None and (not isinstance(v, str) or len(v) > MAX_TEXT):
                problems.append(f"part {nid}: {f} must be text of at most {MAX_TEXT} characters")
        items = n.get("items")
        if items is not None and (not isinstance(items, list) or not all(isinstance(i, str) for i in items)):
            problems.append(f"part {nid}: items must be a list of text")
        ref = str(n.get("doc") or "").split("#")[0]
        if ref and (".." in Path(ref).parts or not (paths.ROOT / ref).is_file()):
            problems.append(f"part {nid}: document {ref} not found")
    seen = set()
    for e in doc.get("edges", []):
        if set(e) - set(EDGE_FIELDS):
            problems.append(f"arrow {e.get('from')} -> {e.get('to')}: unknown field(s)")
        for end in ("from", "to"):
            if e.get(end) not in ids:
                problems.append(f"arrow {e.get('from')} -> {e.get('to')}: unknown part {e.get(end)!r}")
        if e.get("from") == e.get("to"):
            problems.append(f"arrow {e.get('from')} -> {e.get('to')}: an arrow joins two different parts")
        if (e.get("from"), e.get("to")) in seen:
            problems.append(f"arrow {e.get('from')} -> {e.get('to')} is drawn twice")
        seen.add((e.get("from"), e.get("to")))
        if e.get("label") is not None and (not isinstance(e["label"], str) or len(e["label"]) > 80):
            problems.append(f"arrow {e.get('from')} -> {e.get('to')}: label must be text of at most 80 characters")
    if problems:
        raise ValueError("target architecture: " + "; ".join(problems))
    return doc


def _read(path: Path | None) -> tuple[dict, str]:
    text = Path(path or TARGET_FILE).read_text()
    return yaml.safe_load(text) or {}, text


def load(path: Path | None = None) -> dict:
    return validate(_read(path)[0])


def describe(path: Path | None = None) -> dict:
    doc, text = _read(path)
    validate(doc)
    on = intake.is_on()
    nodes = []
    for n in doc["nodes"]:
        paused = not on and n["layer"] in ("sources", "connectors")
        nodes.append({"detail": "", "today": "", "missing": "", **n, "items": n.get("items") or [],
                      "doc": n.get("doc"), "paused": paused})
    counts = {s: sum(1 for n in nodes if n["status"] == s) for s in STATUSES}
    target = Path(path or TARGET_FILE)
    try:
        shown = str(target.relative_to(paths.ROOT))
    except ValueError:
        shown = str(target)
    return {"about": doc.get("about") or {}, "layers": doc["layers"], "nodes": nodes,
            "edges": [{**e, "label": e.get("label", "")} for e in doc["edges"]], "counts": counts,
            "intakeOn": on, "file": shown, "version": version_of(text), "updated": doc.get("updated")}


def _clean_node(n: dict) -> dict:
    out = {}
    for f in NODE_FIELDS:
        v = n.get(f)
        if isinstance(v, str):
            v = v.strip()
        if f == "items" and isinstance(v, list):
            v = [str(i).strip() for i in v if str(i).strip()]
        if v in (None, "", []):
            continue
        out[f] = v
    return out


def _clean_edge(e: dict) -> dict:
    out = {"from": e.get("from"), "to": e.get("to")}
    if str(e.get("label") or "").strip():
        out["label"] = str(e["label"]).strip()
    return out


def _flow(d: dict) -> str:
    return yaml.safe_dump(d, default_flow_style=True, sort_keys=False, allow_unicode=True, width=10**6).strip()


def render(doc: dict) -> str:
    """The file's text: about and the parts in block style, layers and arrows one per line, so a diff stays readable."""
    out = [HEADER]
    out.append(yaml.safe_dump({"about": doc.get("about") or {}}, sort_keys=False, allow_unicode=True, width=120))
    if doc.get("updated"):
        out.append("updated: " + _flow(doc["updated"]) + "\n")
    out.append("layers:\n" + "".join(f"- {_flow(l)}\n" for l in doc["layers"]))
    out.append(yaml.safe_dump({"nodes": doc["nodes"]}, sort_keys=False, allow_unicode=True, width=120))
    out.append("edges:\n" + "".join(f"- {_flow(e)}\n" for e in doc["edges"]))
    return "".join(out)


def save(nodes: list[dict], edges: list[dict], version: str, by: str, path: Path | None = None,
         backup: Path | None = None) -> dict:
    """Write the edited parts and arrows (about and layers stay as they are). Raises Conflict when the file changed
    since `version` was read, ValueError when a check fails; either way nothing is written."""
    target = Path(path or TARGET_FILE)
    current, text = _read(target)
    if version != version_of(text):
        raise Conflict("the target file changed since you opened it; reload to see the newer version")
    doc = {"about": current.get("about") or {}, "layers": current["layers"],
           "updated": {"by": by, "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
           "nodes": [_clean_node(n) for n in nodes], "edges": [_clean_edge(e) for e in edges]}
    validate(doc)
    new_text = render(doc)
    if yaml.safe_load(new_text) != doc:                      # the written file must read back as exactly this
        raise ValueError("target architecture: the file could not be written faithfully")
    bk = Path(backup or BACKUP_FILE)
    bk.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(target, bk)
    tmp = target.with_suffix(".yaml.tmp")
    tmp.write_text(new_text)
    os.replace(tmp, target)
    return describe(target)
