"""The key figures, charts and tables shown with an answer, and the questions offered after it.

All of them are made from the rows a lookup returned, never from the model's text. Its columns get plain names here; what a
reader has no use for, such as record ids, stays in the rows but gets no column.
"""
from __future__ import annotations

import re
from datetime import date

from procintel.portfolio.plans import METHOD_CODES

METHODS = {code: name for name, code in METHOD_CODES.items()}
MOST = 2        # charts and tables under one answer
BROAD = 40      # words: a shorter answer about one record needs no figures and chart beside it
ONE_RECORD = ("get_project", "get_package")

# column: (heading, type, unit)
COLUMNS = {
    "name": ("Project", "string", None), "country": ("Country", "country", None), "sector": ("Sector", "string", None),
    "level": ("Level", "string", None), "cause": ("Cause", "string", None), "risk": ("Risk", "string", None), "package": ("Package", "string", None),
    "description": ("Description", "string", None), "title": ("Document", "string", None), "doc_type": ("Type", "string", None),
    "supplier_name": ("Supplier", "string", None), "supplier": ("Supplier", "string", None),
    "category": ("Category", "string", None), "method_code": ("Method", "string", None), "method": ("Method", "string", None),
    "status": ("Status", "string", None), "year": ("Year", "string", None), "count": ("Number", "number", None),
    "value_usd": ("Value", "number", "USD"), "contract_value_usd": ("Contract value", "number", "USD"),
    "estimated_usd": ("Estimate", "number", "USD"), "amount_usd": ("Value", "number", "USD"),
    "commitment_usd": ("Commitment", "number", "USD"), "principal_usd": ("Loan", "number", "USD"),
    "disbursed_usd": ("Paid out", "number", "USD"), "undisbursed_usd": ("Not yet paid out", "number", "USD"),
    "first_notice_on": ("Notice", "date", None), "signed_on": ("Signed", "date", None),
    "published_on": ("Published", "date", None), "closing_date": ("Closes", "date", None), "since": ("Since", "date", None),
    "step": ("Step", "string", None), "planned_on": ("Planned", "date", None), "actual_on": ("Actual", "date", None),
    "days_late": ("Days late", "number", None), "rating": ("Rating", "string", None), "value": ("Value", "string", None),
    "reported_on": ("Reported", "date", None), "place": ("Place", "string", None), "precision": ("Precision", "string", None),
    "latitude": ("Latitude", "number", None), "longitude": ("Longitude", "number", None), "dataset": ("Records", "string", None),
    "paid_so_far_usd": ("Paid out so far", "number", "USD"), "planned_so_far_usd": ("Planned so far", "number", "USD"),
    "fiscal_year": ("Fiscal year", "string", None),
    "records": ("Number", "number", None), "retrieved_on": ("Loaded", "date", None),
}

# lookup: (title of its table, shown without being asked for)
TITLES = {
    "list_projects": ("Projects", True), "get_project": ("Financing", False), "project_progress": ("Latest ratings", True),
    "search_packages": ("Packages", True), "get_package": ("Steps of the package", True),
    "search_steps": ("Procurement steps", True), "search_contracts": ("Contracts", True), "summarize": ("Totals", True),
    "list_risks": ("Risks", True), "search_documents": ("Documents", True), "list_places": ("Places", True),
    "what_is_loaded": ("Loaded records", False),
}

# what a description is of
SUBJECTS = {"search_packages": "Package", "search_contracts": "Contract"}

# lookup: what a reader may ask next. Each question is one the lookups can answer.
NEXT = {
    "what_is_loaded": ("Which projects are loaded?", "What are the high risks?", "What are the largest contracts?"),
    "list_projects": ("What are the high risks?", "How many packages are finished?", "What are the largest contracts?"),
    "get_project": ("What are the latest ratings?", "What are the high risks?", "How many packages are finished?"),
    "project_progress": ("What are the high risks?", "Which steps are late?", "How much of the loan is paid out?"),
    "search_packages": ("Which steps are late?", "How many packages are finished?", "Which suppliers won the most?"),
    "get_package": ("Are there risks on this package?", "Which packages are similar to this one?", "Which steps are late?"),
    "search_steps": ("What are the high risks?", "Which packages have had no award?", "What are the largest packages?"),
    "search_contracts": ("Which suppliers won the most?", "How does contract value split by method?",
                         "How much was signed each year?"),
    "summarize": ("What are the largest contracts?", "Which steps are late?", "What are the high risks?"),
    "list_risks": ("Which steps are late?", "What are the medium risks?", "What are the latest ratings?"),
    "search_documents": ("What are the latest ratings?", "Which procurement plans are public?", "What are the high risks?"),
    "list_places": ("How far is the work at each site?", "What are the largest packages?", "What are the high risks?"),
}


def _column(key: str, rows: list[dict]) -> dict:
    label, kind, unit = COLUMNS[key]
    if kind == "string" and all(isinstance(r.get(key), (int, float)) or r.get(key) is None for r in rows):
        kind = "number"
    return {"key": key, "label": label, "type": kind, **({"unit": unit} if unit else {})}


def _tidy(key: str, value):
    """Text on one line, a method by its name, and a state with a capital."""
    if not isinstance(value, str):
        return value
    value = " ".join(value.split())
    if key in ("method", "method_code"):
        return METHODS.get(value, value)
    return value[:1].upper() + value[1:] if key in ("status", "level", "precision") else value


def data(rows: list[dict], total: int | None = None) -> dict:
    """The columns with a plain name and at least one value. A link of a row stays in it as `url`."""
    keys = [k for k in rows[0] if k in COLUMNS and any(r.get(k) not in (None, "") for r in rows)]
    total = max(total or 0, len(rows))
    return {"columns": [_column(k, rows) for k in keys],
            "rows": [{k: _tidy(k, r.get(k)) for k in [*keys, *(["url"] if r.get("url") else [])]} for r in rows],
            "total_rows": total, "truncated": total > len(rows)}


def block(found: dict, number: int) -> dict:
    title = TITLES.get(found["lookup"], ("Records used", False))[0]
    table = data(found["rows"], found.get("total"))
    for column in table["columns"]:
        if column["key"] == "description":
            column["label"] = SUBJECTS.get(found["lookup"], column["label"])
    return {"id": f"blk_{number}", "type": "table", "title": f"{title}{found.get('about', '')}",
            "citation_numbers": [found["number"]], "data": table,
            "description": f"{len(table['rows'])} of {table['total_rows']} rows from the records used in the answer."}


def wanted(tables: list[dict]) -> list[dict]:
    """The tables worth showing unasked: lists the answer cites, not a single record."""
    return [t for t in tables if TITLES.get(t["lookup"], ("", False))[1] and len(t["rows"]) > 1][:MOST]


def about(args: dict) -> str:
    """What a list was narrowed to, for its title."""
    kept = [str(v) for k, v in args.items() if k not in ("project_id", "package_id", "limit", "dataset") and v not in (None, "")]
    return f": {', '.join(kept).replace('_', ' ')}"[:80] if kept else ""


def _figure(title: str, value, unit: str | None = None) -> dict:
    return {"title": title, "value": round(value, 2), "unit": unit}


def figures(name: str, result: dict, narrowed: str = "", today: date | None = None) -> list[dict]:
    """The key figures of a lookup, from all its matches and not only the rows listed. Fewer than two say too little."""
    out: list[dict] = []
    if name == "get_project" and result.get("project"):
        project, loan = result["project"][0], result["project"][0].get("commitment_usd")
        paid = sum(f.get("disbursed_usd") or 0 for f in result["financing"])
        if loan:
            out += [_figure("Loan", loan, "USD"), _figure("Loan paid out", round(100 * paid / loan), "%")]
        if project.get("closing_date"):
            left = (date.fromisoformat(project["closing_date"][:10]) - (today or date.today())).days
            out.append(_figure("Until the closing date" if left >= 0 else "Since the closing date", abs(left), "days"))
    elif name == "get_package":
        package, late = result["package"], [r["days_late"] for r in result["rows"] if r["days_late"]]
        if package.get("valueUsd"):
            out.append(_figure("Contract value", package["valueUsd"], "USD"))
        if package.get("ageDays") is not None:
            out.append(_figure("From notice to contract" if package.get("awardDate") else "Since the notice", package["ageDays"], "days"))
        if late:
            out.append(_figure("Longest delay of a step", max(late), "days"))
    elif name == "list_risks":
        out = [_figure(f"{level.title()} risks", result["count_by_level"].get(level, 0)) for level in ("high", "medium", "low")] if result["total"] else []
    elif name == "search_steps" and result.get("longest_delay_days"):
        out = [_figure("Late steps", result["total"]), _figure("Longest delay", result["longest_delay_days"], "days")]
    elif name in ("search_packages", "search_contracts") and result["total"] > 1 and result["total_usd"]:
        out = [_figure(f"{TITLES[name][0]}{narrowed}", result["total"]), _figure("Contract value in total", result["total_usd"], "USD")]
        states = result.get("count_by_status") or {}
        out[1:1] = [_figure(state.title(), states[state]) for state in ("active", "finished") if len(states) > 1 and state in states]
    return out if len(out) > 1 else []


def chart(name: str, args: dict, result: dict) -> dict | None:
    """The bar chart of a lookup that holds totals: its title, the column of the labels, that of the bars, and the rows."""
    if name == "summarize":
        rows, group = result["rows"], args["group_by"]
        y = "value_usd" if any(r["value_usd"] for r in rows) else "count"
        made = {"title": f"{'Contract value' if y == 'value_usd' else 'Number of ' + args['dataset']} by {group}", "x": group, "y": y, "rows": rows}
    elif name == "list_risks":
        level = f"{args['level']} ".lower() if args.get("level") else ""
        ordered = sorted(result["count_by_cause"].items(), key=lambda i: (-i[1], i[0]))
        made = {"title": f"What causes the {level}risks", "x": "cause", "y": "count", "rows": [{"cause": k, "count": n} for k, n in ordered]}
    elif name == "get_project":
        made = {"title": "Paid out so far, at the end of each fiscal year", "x": "fiscal_year", "y": "paid_so_far_usd",
                "rows": result["total_at_the_end_of_each_fiscal_year"]}
    else:
        return None
    return made if len(made["rows"]) > 1 else None


def figure_blocks(found: list[dict], text: str) -> list[dict]:
    """The figures of the last lookup the answer cites that has some."""
    last = next((f for f in reversed(found) if f.get("figures") and _fits(f, text)), None)
    return [{"id": f"fig_{i + 1}", "type": "metric", "citation_numbers": [last["number"]], **figure,
             "description": " ".join(str(v) for v in (figure["value"], figure["unit"]) if v is not None)}
            for i, figure in enumerate(last["figures"])] if last else []


def chart_block(found: dict, number: int) -> dict:
    made = found["chart"]
    table = data(made["rows"])
    return {"id": f"blk_{number}", "type": "chart", "chart_type": "bar", "title": made["title"], "x": made["x"], "y": [made["y"]],
            "citation_numbers": [found["number"]], "data": table,
            "description": f"Bar chart of {len(table['rows'])} rows from the records used in the answer."}


def _fits(found: dict, text: str) -> bool:
    return found["lookup"] not in ONE_RECORD or len(text.split()) > BROAD


def visuals(found: list[dict], text: str) -> list[dict]:
    """What shows unasked: key figures, then charts and tables. Totals have a chart that also opens as a table."""
    makers = [(chart_block, f) for f in found if f.get("chart") and _fits(f, text)]
    makers += [(block, t) for t in wanted([f for f in found if f["rows"]]) if t["lookup"] != "summarize" or not t.get("chart")]
    return figure_blocks(found, text) + [make(f, i + 1) for i, (make, f) in enumerate(makers[:MOST])]


def _same(a: str, b: str) -> bool:
    return re.sub(r"\W+", " ", a.lower()).strip() == re.sub(r"\W+", " ", b.lower()).strip()


def follow_ups(names: list[str], asked: list[str]) -> list[str]:
    """Up to three questions, from the lookups the answer used, leaving out what was already asked."""
    out: list[str] = []
    for name in [*reversed(names), "what_is_loaded"]:
        for question in NEXT.get(name, ()):
            if len(out) < 3 and question not in out and not any(_same(question, a) for a in asked):
                out.append(question)
    return out
