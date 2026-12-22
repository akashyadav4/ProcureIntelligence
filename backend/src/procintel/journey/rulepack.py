"""The rule pack: rules.json files loaded once, with a version every finding records."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

RULES_DIR = Path(__file__).parent / "rules"


class RulePack:
    def __init__(self, data: dict, thresholds: dict):
        self.version: str = data["version"]
        self._rules: dict[str, dict] = data["rules"]
        self._not_checked: dict[str, list[str]] = data["notChecked"]
        self.thresholds = thresholds

    def rule_ids(self) -> list[str]:
        return sorted(self._rules)

    def rule(self, rule_id: str) -> dict:
        return self._rules[rule_id]

    def not_checked(self, step: int) -> list[str]:
        return list(self._not_checked.get(str(step), []))

    def describe(self) -> dict:
        return {"version": self.version, "rules": [self._rules[i] for i in self.rule_ids()],
                "notChecked": {k: list(v) for k, v in self._not_checked.items()}}


def _validate(data: dict) -> None:
    for key in ("version", "rules", "notChecked"):
        if key not in data:
            raise ValueError(f"rules/pack.json lacks '{key}'")
    for rule_id, rule in data["rules"].items():
        src = rule.get("source") or {}
        if rule.get("id") != rule_id or not all(src.get(k) for k in ("document", "edition", "paragraph")):
            raise ValueError(f"rule {rule_id} needs its own id and a source with document, edition and paragraph")


@lru_cache(maxsize=1)
def get() -> RulePack:
    data = json.loads((RULES_DIR / "pack.json").read_text())
    _validate(data)
    thresholds_file = RULES_DIR / "thresholds.json"
    thresholds = json.loads(thresholds_file.read_text()) if thresholds_file.exists() else {}
    return RulePack(data, thresholds)


def clear() -> None:
    get.cache_clear()
