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


VALUE = "coalesce(k.awarded_usd, k.estimated_usd)"      # the awarded value, else the estimate in the plan
# field -> where it is: p a project, k a package, x a location. A list has several values.
COLUMNS = {"region": "p.region", "country": ["p.country_code", "p.country_name"], "project": ["p.project_id", "p.name"],
           "sector": "p.sector", "theme": "p.themes", "projectStatus": "p.status", "commitmentUsd": "p.commitment_usd",
           "stage": "k.stage", "category": "k.category", "method": "k.method", "agency": "k.agency", "severity": "k.severities",
           "valueUsd": VALUE, "signedOn": "k.signed_on", "description": "k.description", "place": "k.places",
           "precision": "x.precision"}


def condition(c: dict) -> tuple[str, list]:
    """One checked condition as SQL. An unknown value matches no condition, `is_not` included: unknown is not different."""
    column, op, value = COLUMNS[c["field"]], c["op"], c["value"]
    if FIELDS[c["field"]][2] != "text":
        if op == "between":
            sql, params = f"{column} BETWEEN ? AND ?", list(value)
        else:
            sql, params = f"{column} {'=' if op == 'is' else '>=' if op in ('at_least', 'on_or_after') else '<='} ?", [value]
        return f"coalesce({sql}, false)", params
    if isinstance(column, list):
        column = f"[{', '.join(column)}]"
    elif c["field"] not in ("theme", "severity", "place"):
        column = f"[{column}]"
    want = [w.lower() for w in (value if isinstance(value, list) else [value])]
    have = f"list_transform(list_filter({column}, lambda v: v IS NOT NULL), lambda v: lower(v))"
    if op == "contains":
        text = f"array_to_string({have}, chr(10))"
        return f"coalesce({' OR '.join(f'contains({text}, ?)' for _ in want)}, false)", want
    hit = f"list_has_any({have}, ?::VARCHAR[])"
    return f"coalesce({f'NOT {hit} AND len({have}) > 0' if op == 'is_not' else hit}, false)", [want]


def split(rules: list[dict]) -> dict[str, tuple[str, list]]:
    """The enabled rules as SQL conditions, by what they decide on: a project, a package or a location."""
    parts: dict[str, list] = {"project": [], "package": [], "location": []}
    for rule in (r for r in rules if r["enabled"]):
        kinds = {FIELDS[c["field"]][1] for c in rule["conditions"]}
        if {"location", "package"} <= kinds:
            raise BadFilter("a rule cannot mix location precision with package fields")
        level = "location" if "location" in kinds else "package" if "package" in kinds else "project"
        found = [condition(c) for c in rule["conditions"]]
        parts[level].append(("(" + (" AND " if rule["match"] == "all" else " OR ").join(s for s, _ in found) + ")",
                             [v for _, params in found for v in params]))
    return {level: (" AND ".join(s for s, _ in found), [v for _, params in found for v in params]) for level, found in parts.items()}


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
