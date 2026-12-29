"""One set of filter fields for the filter panel, custom rules and the map agent.

A condition is {"field", "op", "value"}; a rule is {"name", "match": "all" or "any", "enabled", "conditions"}. A package
field also decides which projects match: those with at least one matching package.
"""
from __future__ import annotations

OPS = {"text": ("is", "is_not", "contains"), "number": ("is", "at_least", "at_most", "between"),
       "date": ("on_or_after", "on_or_before", "between")}
# field -> (label, what it describes, kind)
FIELDS = {
    "region": ("Region", "project", "text"), "country": ("Country", "project", "text"),
    "project": ("Project", "project", "text"), "sector": ("Sector", "project", "text"), "theme": ("Theme", "project", "text"),
    "projectStatus": ("Project status", "project", "text"), "commitmentUsd": ("Commitment, US$", "project", "number"),
    "stage": ("Procurement stage", "package", "text"), "category": ("Category", "package", "text"),
    "method": ("Procurement method", "package", "text"), "agency": ("Implementing agency code", "package", "text"),
    "severity": ("Recorded warning severity", "package", "text"), "valueUsd": ("Package value, US$", "package", "number"),
    "signedOn": ("Contract signed on", "package", "date"), "description": ("Description", "package", "text"),
    "place": ("Place", "package", "text"), "precision": ("Location precision", "location", "text"),
}


class BadFilter(ValueError):
    pass


def package_value(k: dict) -> float | None:
    """The awarded value, else the estimate in the plan."""
    return k["contract_value_usd"] if k["contract_value_usd"] is not None else k["estimated_usd"]


def value_of(field: str, project: dict, package: dict | None, severities: dict[str, set], places: dict[str, set]):
    country = project["country"] or {}
    if field in ("region", "country", "project", "theme", "sector", "projectStatus", "commitmentUsd"):
        return {"region": country.get("region"), "country": [country.get("code"), country.get("name")],
                "project": [project["projectId"], project["name"]], "theme": [t["name"] for t in project["themes"]],
                "sector": project["sector"], "projectStatus": project["status"], "commitmentUsd": project["commitmentUsd"]}[field]
    if field == "severity":
        return sorted(severities.get(package["package_id"], ()))
    if field == "place":
        return sorted(places.get(package["package_id"], ()))
    return {"stage": package["status"], "category": package["category"], "method": package["method_code"],
            "agency": package["agency"], "valueUsd": package_value(package), "signedOn": package["signed_on"],
            "description": package["description"]}[field]


def test(actual, op: str, wanted) -> bool:
    """An unknown value matches no condition, `is_not` included: unknown is not the same as different."""
    have = [v for v in (actual if isinstance(actual, list) else [actual]) if v is not None]
    if not have:
        return False
    if op in ("is", "is_not", "contains"):
        want = [str(w).lower() for w in (wanted if isinstance(wanted, list) else [wanted])]
        texts = [str(v).lower() for v in have]
        hit = any(w in t for w in want for t in texts) if op == "contains" else any(t in want for t in texts)
        return not hit if op == "is_not" else hit
    low, high = wanted if op == "between" else (wanted, None) if op in ("at_least", "on_or_after") else (None, wanted)
    return any((low is None or v >= low) and (high is None or v <= high) for v in have)


def check(rules: list[dict]) -> list[dict]:
    """The rules with every condition checked; a wrong one is refused with a reason a person can act on."""
    if not isinstance(rules, list):
        raise BadFilter("rules must be a list")
    out = []
    for n, rule in enumerate(rules, 1):
        if not isinstance(rule, dict) or not isinstance(rule.get("conditions") or [], list):
            raise BadFilter("each rule needs a list of conditions")
        conditions = []
        for c in rule.get("conditions") or []:
            if not isinstance(c, dict):
                raise BadFilter("a condition is {field, op, value}")
            field, op, value = c.get("field"), c.get("op"), c.get("value")
            if not isinstance(field, str) or field not in FIELDS:
                raise BadFilter(f"unknown field {field!r}; use one of {', '.join(FIELDS)}")
            kind = FIELDS[field][2]
            if op not in OPS[kind]:
                raise BadFilter(f"{field} takes {', '.join(OPS[kind])}, not {op!r}")
            values = value if isinstance(value, list) else [value]
            right = (int, float) if kind == "number" else str
            if not values or any(not isinstance(v, right) or isinstance(v, bool) or (kind == "number" and not -1e18 < v < 1e18)
                                 for v in values):
                raise BadFilter(f"{field} needs a {kind} value")
            if kind != "text" and (isinstance(value, list) and len(value) == 2) != (op == "between"):
                raise BadFilter(f"{field}: 'between' takes two values and the other conditions take one")
            if kind != "text" and op != "between" and isinstance(value, list):
                raise BadFilter(f"{field}: {op} takes one value")
            conditions.append({"field": field, "op": op, "value": value})
        if rule.get("match", "all") not in ("all", "any"):
            raise BadFilter("match is 'all' or 'any'")
        if not conditions:
            raise BadFilter("a rule needs at least one condition")
        out.append({"name": str(rule.get("name") or f"Rule {n}")[:200], "match": rule.get("match", "all"),
                    "enabled": rule.get("enabled", True) is not False, "conditions": conditions})
    return out


def apply(rules: list[dict], projects: list[dict], packages: list[dict], locations: list[dict], severities: dict[str, set],
          places: dict[str, set]) -> tuple[list[dict], list[dict], list[dict]]:
    """(projects, packages, locations) that pass every enabled rule."""
    by_id = {p["projectId"]: p for p in projects}
    for rule in (r for r in rules if r["enabled"]):
        kinds = {FIELDS[c["field"]][1] for c in rule["conditions"]}
        decide = all if rule["match"] == "all" else any

        def fits(project, package=None, location=None):
            results = []
            for c in rule["conditions"]:
                level = FIELDS[c["field"]][1]
                if level == "location":
                    results.append(location is not None and test(location["precision"], c["op"], c["value"]))
                elif level == "package" and package is None:
                    results.append(False)
                else:
                    results.append(test(value_of(c["field"], project, package, severities, places), c["op"], c["value"]))
            return decide(results)

        if kinds <= {"project"}:
            by_id = {i: p for i, p in by_id.items() if fits(p)}
        elif "location" in kinds:
            if "package" in kinds:
                raise BadFilter("a rule cannot mix location precision with package fields")
            locations = [x for x in locations if x["project_id"] in by_id and fits(by_id[x["project_id"]], location=x)]
            by_id = {i: p for i, p in by_id.items() if i in {x["project_id"] for x in locations}}
        else:
            packages = [k for k in packages if k["project_id"] in by_id and fits(by_id[k["project_id"]], package=k)]
            by_id = {i: p for i, p in by_id.items() if i in {k["project_id"] for k in packages}}
    return (list(by_id.values()), [k for k in packages if k["project_id"] in by_id],
            [x for x in locations if x["project_id"] in by_id])
