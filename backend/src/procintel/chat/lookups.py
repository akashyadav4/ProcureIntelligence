"""The lookups the model may ask for. Each one reads gold tables and says which records it used.

Arguments come from a model, so every one is checked here; none is ever put into SQL.
No project, country or supplier is named in this file.
"""
from __future__ import annotations

from collections import defaultdict

from procintel.portfolio import records
from procintel.workspace import facts

LIMIT = 20
TEXT = {"type": "string"}
NUMBER = {"type": "number"}


class BadArgument(ValueError):
    pass


def _text(args: dict, name: str) -> str:
    value = args.get(name)
    if value is not None and not isinstance(value, (str, int, float)):
        raise BadArgument(f"{name} must be text")
    return str(value or "").strip()[:200]


def _number(args: dict, name: str) -> float | None:
    value = args.get(name)
    if value in (None, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        raise BadArgument(f"{name} must be a number") from None


def _ids(args: dict) -> list[str]:
    """The project asked for, or every loaded project."""
    wanted = _text(args, "project_id")
    if not wanted:
        return [p["projectId"] for p in facts.projects()]
    if not facts.project(wanted):
        # The chat history holds no ids, so a model may make one up: tell it which there are.
        loaded = "; ".join(f"{p['projectId']} {p['name']}" for p in facts.projects()[:LIMIT])
        raise BadArgument(f"no such project: {wanted}. The loaded projects are: {loaded}")
    return [wanted]


def _rows(table: str, ids: list[str]) -> list[dict]:
    return records.table(table, ids) if facts.has_table(table) else []


def _matches(row: dict, args: dict, fields: tuple[str, ...], text_fields: tuple[str, ...], money: str) -> bool:
    for name, column in fields:
        wanted = _text(args, name).lower()
        if wanted and wanted != str(row.get(column) or "").lower():
            return False
    words = _text(args, "text").lower().split()
    if words and not all(w in " ".join(str(row.get(f) or "") for f in text_fields).lower() for w in words):
        return False
    low, high, value = _number(args, "min_usd"), _number(args, "max_usd"), row.get(money)
    if (low is not None or high is not None) and value is None:
        return False
    return not ((low is not None and value < low) or (high is not None and value > high))


def _listing(found: list[dict], money: str, keep: tuple[str, ...]) -> dict:
    found = sorted(found, key=lambda r: -(r.get(money) or 0))
    return {"total": len(found), "total_usd": round(sum(r.get(money) or 0 for r in found), 2), "shown": min(len(found), LIMIT),
            "rows": [{k: r.get(k) for k in keep} for r in found[:LIMIT]]}


def list_projects(args: dict) -> dict:
    words = _text(args, "text").lower()
    found = [p for p in facts.projects()
             if not words or words in f"{p['projectId']} {p['name']} {(p['country'] or {}).get('name')} {p['sector']}".lower()]
    return {"total": len(found), "shown": min(len(found), LIMIT),
            "rows": [{**facts.summary(p), "commitment_usd": p["commitmentUsd"], "closing_date": p["closingDate"]}
                     for p in found[:LIMIT]]}


def get_project(args: dict) -> dict:
    if not _text(args, "project_id"):
        raise BadArgument("project_id is needed")
    ids = _ids(args)
    # The profile holds the closing date before the latest extensions; the catalog has the current one.
    closing = facts.project(ids[0])["closingDate"]
    return {"project": [{**r, "closing_date": closing} for r in _rows("project_profile", ids)[:1]],
            "financing": _rows("financing_view", ids),
            "disbursement_plan": _rows("disbursement_plan", ids)[-6:], "changes": _rows("project_change", ids)[-LIMIT:]}


def project_progress(args: dict) -> dict:
    if not _text(args, "project_id"):
        raise BadArgument("project_id is needed")
    ids = _ids(args)
    ratings = sorted(_rows("project_rating", ids), key=lambda r: r["reported_on"] or "")
    indicators = _rows("result_indicator", ids)
    newest = max((r["report_no"] for r in indicators), default=None)
    return {"latest_ratings": list({r["rating"]: r for r in ratings}.values()),
            "indicators": [r for r in indicators if r["report_no"] == newest][:40],
            "site_progress": _rows("site_progress", ids)}


def search_packages(args: dict) -> dict:
    found = [r for r in _rows("package_view", _ids(args))
             if _matches(r, args, (("status", "status"), ("method", "method_code"), ("category", "category")),
                         ("description", "reference"), "contract_value_usd")]
    return _listing(found, "contract_value_usd", ("package_id", "project_id", "description", "category", "method_code", "status",
                                                  "first_notice_on", "deadline_on", "signed_on", "contract_value_usd"))


def search_contracts(args: dict) -> dict:
    supplier = _text(args, "supplier").lower()
    found = [r for r in _rows("contract_view", _ids(args))
             if (not supplier or supplier in str(r.get("supplier_name") or "").lower())
             and _matches(r, args, (("method", "method_code"), ("category", "category")), ("description",), "amount_usd")]
    return _listing(found, "amount_usd", ("contract_id", "project_id", "description", "category", "method_code", "signed_on",
                                          "amount_usd", "supplier_name", "supplier_country_code"))


GROUPS = {"contracts": {"supplier": "supplier_name", "method": "method_code", "category": "category", "year": "signed_on"},
          "packages": {"method": "method_code", "category": "category", "status": "status", "year": "signed_on"}}


def summarize(args: dict) -> dict:
    dataset, group_by = _text(args, "dataset"), _text(args, "group_by")
    if group_by not in GROUPS.get(dataset, {}):
        raise BadArgument("dataset is contracts (group_by supplier, method, category, year) or packages "
                          "(group_by method, category, status, year)")
    table, money = ("contract_view", "amount_usd") if dataset == "contracts" else ("package_view", "contract_value_usd")
    totals: dict[str, list] = defaultdict(lambda: [0, 0.0])
    for r in _rows(table, _ids(args)):
        key = str(r.get(GROUPS[dataset][group_by]) or "not known")
        entry = totals[key[:4] if group_by == "year" else key]
        entry[0] += 1
        entry[1] += r.get(money) or 0
    ordered = sorted(totals.items(), key=(lambda i: i[0]) if group_by == "year" else (lambda i: (-i[1][1], i[0])))
    return {"total": sum(n for n, _ in totals.values()), "total_usd": round(sum(v for _, v in totals.values()), 2),
            "groups": len(ordered), "shown": min(len(ordered), LIMIT),
            "rows": [{group_by: key, "count": n, "value_usd": round(v, 2)} for key, (n, v) in ordered[:LIMIT]]}


def search_documents(args: dict) -> dict:
    """Titles, types and links only: what a document says is not loaded."""
    words, kind = _text(args, "text").lower().split(), _text(args, "doc_type").lower()
    found = [r for r in _rows("document", _ids(args))
             if all(w in str(r["title"]).lower() for w in words) and (not kind or kind in str(r["doc_type"]).lower())]
    found.sort(key=lambda r: r["published_on"] or "", reverse=True)
    return {"total": len(found), "shown": min(len(found), LIMIT),
            "rows": [{k: r[k] for k in ("doc_id", "project_id", "doc_type", "title", "published_on", "url")} for r in found[:LIMIT]]}


# name: (function, title of the citation, dataset, what the model reads, arguments, required arguments)
LOOKUPS = {
    "list_projects": (list_projects, "Project records", "plans", "The loaded projects, with their ids, names and closing dates.", {"text": TEXT}, ()),
    "get_project": (get_project, "Project and financing records", "plans",
                    "One project: approval and closing dates, status, commitment, financing, amounts disbursed and changes.", {"project_id": TEXT}, ("project_id",)),
    "project_progress": (project_progress, "Progress reports", "plans",
                         "One project's latest ratings, result indicators and site progress.", {"project_id": TEXT}, ("project_id",)),
    "search_packages": (search_packages, "Procurement package records", "plans",
                        "Procurement packages. status is awarded or unknown; method is a code such as RFB or QCBS.",
                        {"project_id": TEXT, "text": TEXT, "status": TEXT, "method": TEXT, "category": TEXT,
                         "min_usd": NUMBER, "max_usd": NUMBER}, ()),
    "search_contracts": (search_contracts, "Contract records", "contracts", "Signed contracts, one by one, largest first. To rank or total suppliers, use summarize.",
                         {"project_id": TEXT, "text": TEXT, "supplier": TEXT, "method": TEXT, "category": TEXT,
                          "min_usd": NUMBER, "max_usd": NUMBER}, ()),
    "summarize": (summarize, "Totals", "contracts",
                  "Counts and value in US dollars, grouped. total and total_usd cover all records, groups is how many groups there are. "
                  "dataset: contracts or packages.",
                  {"dataset": TEXT, "group_by": TEXT, "project_id": TEXT}, ("dataset", "group_by")),
    "search_documents": (search_documents, "Project documents (titles only)", "plans",
                         "Which public documents a project has, with dates and links. Their contents are not loaded.",
                         {"project_id": TEXT, "text": TEXT, "doc_type": TEXT}, ()),
}


def schemas() -> list[dict]:
    # An argument that may be left out may also be null: some models send null, and some services then refuse the reply.
    return [{"type": "function", "function": {"name": name, "description": about, "parameters": {
                "type": "object", "required": list(required),
                "properties": {k: {"type": v["type"] if k in required else [v["type"], "null"]} for k, v in args.items()}}}}
            for name, (_, _, _, about, args, required) in LOOKUPS.items()]


def run(name: str, args: dict) -> dict:
    if name not in LOOKUPS:
        raise BadArgument(f"no such lookup: {name}")
    return LOOKUPS[name][0](args)


def citation(name: str, args: dict, result: dict, number: int) -> dict:
    """What an answer points to when it uses this lookup."""
    _, title, dataset, *_ = LOOKUPS[name]
    used = ", ".join(f"{k}: {v}" for k, v in args.items() if v not in (None, ""))
    query = None
    if name == "summarize":
        dataset = "contracts" if args.get("dataset") == "contracts" else "plans"
        query = {"dataset": dataset, "measure": "value_usd", "group_by": str(args.get("group_by"))}
    retrieved = max((s["retrievedOn"] for s in records.sources() if s["retrievedOn"]), default=None)
    return {"number": number, "source_type": "dataset", "title": f"{title}{f' ({used})' if used else ''}"[:300],
            "query": query, "as_of": retrieved, "rows_matched": result.get("total")}
