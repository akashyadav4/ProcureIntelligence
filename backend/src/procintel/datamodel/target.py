"""The intended (target) data platform, from docs/data/target-architecture.yaml, for the Data layer's Target diagram.

load() reads and checks the definition: layers, parts with a status (built, partial, planned) and the design document
each comes from, and edges between parts. describe() adds counts per status and the live intake switch (when intake is
off, the sources and connectors are marked paused). The definition is the place to edit when the design or the status
changes; the diagram follows it.
"""
from __future__ import annotations

from pathlib import Path

import yaml

from procintel.core import intake, paths

TARGET_FILE = paths.ROOT / "docs" / "data" / "target-architecture.yaml"
STATUSES = ("built", "partial", "planned")


def load(path: Path | None = None) -> dict:
    """The definition, checked: a part needs a known layer and status and a unique id; an edge needs two known parts;
    a document link must name a file in the repository."""
    doc = yaml.safe_load(Path(path or TARGET_FILE).read_text()) or {}
    layers = [l["id"] for l in doc.get("layers", [])]
    ids: set[str] = set()
    problems = []
    for n in doc.get("nodes", []):
        if n["id"] in ids:
            problems.append(f"part {n['id']} is defined twice")
        ids.add(n["id"])
        if n.get("layer") not in layers:
            problems.append(f"part {n['id']}: unknown layer {n.get('layer')!r}")
        if n.get("status") not in STATUSES:
            problems.append(f"part {n['id']}: status must be one of {', '.join(STATUSES)}")
        ref = str(n.get("doc", "")).split("#")[0]
        if ref and not (paths.ROOT / ref).exists():
            problems.append(f"part {n['id']}: document {ref} not found")
    for e in doc.get("edges", []):
        for end in ("from", "to"):
            if e.get(end) not in ids:
                problems.append(f"edge {e.get('from')} -> {e.get('to')}: unknown part {e.get(end)!r}")
    if problems:
        raise ValueError("target architecture: " + "; ".join(problems))
    return doc


def describe(path: Path | None = None) -> dict:
    doc = load(path)
    on = intake.is_on()
    nodes = []
    for n in doc["nodes"]:
        paused = not on and n["layer"] in ("sources", "connectors")
        nodes.append({**n, "items": n.get("items", []), "doc": n.get("doc"), "paused": paused})
    counts = {s: sum(1 for n in nodes if n["status"] == s) for s in STATUSES}
    return {"layers": doc["layers"], "nodes": nodes, "edges": [{**e, "label": e.get("label", "")} for e in doc["edges"]],
            "counts": counts, "intakeOn": on, "file": str(TARGET_FILE.relative_to(paths.ROOT))}
