"""The checklist: checks.json shipped with the code, with overrides in the data folder (plan_checks.json).

    {"checks": [{"id": "funding", "enabled": false},                       a shipped check switched off
                {"id": "schedule", "look_for": "...", "name": "Timeline"},   a shipped check changed (only the keys given)
                {"id": "environment", "name": "...", "question": "...", "look_for": "..."}]}   a new check

The file is read on every call, so a change applies to the next request. A bad override is reported with the reason and the shipped
checklist is used instead.
"""
from __future__ import annotations

import json
from importlib import resources
from pathlib import Path

from procintel.core import paths

SHIPPED = Path(str(resources.files("procintel.plancheck") / "checks.json"))
OVERRIDES = "plan_checks.json"
HISTORY = (None, "schedule", "method")        # what history facts a check may use
REQUIRED = ("id", "name", "question", "look_for")


def _override_file() -> Path:
    return paths.DATA_DIR / OVERRIDES


def validate(check: dict) -> list[str]:
    problems = [f"check {check.get('id', '?')}: {k} is missing" for k in REQUIRED if not str(check.get(k) or "").strip()]
    if check.get("history") not in HISTORY:
        problems.append(f"check {check.get('id', '?')}: history must be one of {HISTORY}")
    return problems


def checks(only: list[str] | None = None) -> list[dict]:
    """The enabled checks in order (optionally only these ids)."""
    merged = {c["id"]: dict(c) for c in json.loads(SHIPPED.read_text())["checks"]}
    f = _override_file()
    if f.exists():
        try:
            for c in json.loads(f.read_text()).get("checks", []):
                merged[c["id"]] = {**merged.get(c["id"], {"enabled": True, "history": None}), **c}
            problems = [p for c in merged.values() for p in validate(c)]
            if problems:
                raise ValueError("; ".join(problems))
        except (ValueError, KeyError, TypeError) as e:
            merged = {c["id"]: dict(c) for c in json.loads(SHIPPED.read_text())["checks"]}
            merged["_problem"] = {"id": "_problem", "error": f"{OVERRIDES} ignored: {e}", "enabled": False}
    out = [c for c in merged.values() if c.get("enabled", True) and c["id"] != "_problem"]
    return [c for c in out if not only or c["id"] in only]


def override_problem() -> str | None:
    """Why the override file was ignored, or None."""
    f = _override_file()
    if not f.exists():
        return None
    try:
        merged = {c["id"]: dict(c) for c in json.loads(SHIPPED.read_text())["checks"]}
        for c in json.loads(f.read_text()).get("checks", []):
            merged[c["id"]] = {**merged.get(c["id"], {"enabled": True, "history": None}), **c}
        problems = [p for c in merged.values() for p in validate(c)]
        return "; ".join(problems) or None
    except (ValueError, KeyError, TypeError) as e:
        return str(e)
