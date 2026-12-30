"""The lookups the model may ask for. Each one reads gold tables and says which records it used.

Arguments come from a model, so every one is checked here; none is ever put into SQL.
No project, country or supplier is named in this file.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date

from procintel.packages import record
from procintel.portfolio import plans, progress, records, rules
from procintel.search.keyword import words_of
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


def _choice(args: dict, name: str, choices: tuple[str, ...]) -> str:
    value = _text(args, name).lower()
    if value and value not in choices:
        raise BadArgument(f"{name} must be one of: {', '.join(choices)}")
    return value


def _limit(args: dict) -> int:
    return int(min(max(_number(args, "limit") or LIMIT, 1), LIMIT))


def _within(row: dict, args: dict, money: str) -> bool:
    """The filters every record has: method, category and value."""
    method = _text(args, "method")
    method = plans.METHOD_CODES.get(method.title(), method).upper()
    if method and method != str(row.get("method_code") or "").upper():
        return False
    if _text(args, "category").lower() not in str(row.get("category") or "").lower():
        return False
    low, high, value = _number(args, "min_usd"), _number(args, "max_usd"), row.get(money)
    if (low is not None or high is not None) and value is None:
        return False
    return not ((low is not None and value < low) or (high is not None and value > high))


def _worded(found: list[dict], text: str, fields: tuple[str, ...]) -> list[dict]:
    """The rows whose text holds every word asked for; when none does, those that hold the most, and at least half."""
    words = words_of(text) if text else []
    if not words:
        return found
    scored = [(sum(w in " ".join(str(r.get(f) or "") for f in fields).lower() for w in words), r) for r in found]
    best = max((hits for hits, _ in scored), default=0)
    return [r for hits, r in scored if hits == best] if best >= (len(words) + 1) // 2 else []


def _shown(found: list[dict], args: dict, keep: tuple[str, ...]) -> dict:
    rows = [{k: r.get(k) for k in keep} for r in found[:_limit(args)]]
    return {"total": len(found), "shown": len(rows), "rows": rows}


def _listing(found: list[dict], args: dict, money: str, keep: tuple[str, ...]) -> dict:
    found = sorted(found, key=lambda r: -(r.get(money) or 0))
    return {"total_usd": round(sum(r.get(money) or 0 for r in found), 2), **_shown(found, args, keep)}


STATES = ("active", "finished", "stale", "planned", "cancelled")


def _packages(ids: list[str]) -> list[dict]:
    """Every package of the projects, with the state its own page shows."""
    if not facts.has_table("package_view"):
        return []
    today, steps = date.today(), defaultdict(list)
    for m in _rows("plan_milestone", ids):
        steps[m["project_id"], m["activity_ref"]].append(m)
    out = []
    for p in plans.activities(ids):
        known = record.dates(p, sorted(steps[p["project_id"], p["plan_ref"]], key=lambda m: m["sequence"]))
        status = record.state(p, known, today)[0] or ("cancelled" if p["status"] == "cancelled" else "planned")
        out.append({**p, "status": status, "signed_on": known["signed"], "first_notice_on": known["tender"]})
    return out


def list_projects(args: dict) -> dict:
    found = [{**facts.summary(p), "commitment_usd": p["commitmentUsd"], "closing_date": p["closingDate"]} for p in facts.projects()]
    found = [{**p, "closing": _closing(p["closing_date"])} for p in _worded(found, _text(args, "text"), ("id", "name", "country", "sector"))]
    return _shown(found, args, ("id", "name", "country", "sector", "status", "commitment_usd", "closing_date", "closing"))


def _closing(day: str | None) -> str | None:
    """Said in words, because a model reads a date that has passed as one to come."""
    if not day:
        return None
    left = (date.fromisoformat(day[:10]) - date.today()).days
    return f"closes in {left} days" if left > 0 else "closes today" if not left else f"the closing date passed {-left} days ago"


def _paid(ids: list[str]) -> list[dict]:
    """The money paid out and planned so far at each 30 June, from the loan records: the figures of the Risk pages."""
    if not (facts.has_table("loan_balance") and facts.has_table("disbursement_plan")):
        return []
    years = progress.disbursement(ids)[0]["byFiscalYear"]
    return [{"fiscal_year": str(y["fiscalYear"]), "paid_so_far_usd": y["actualUsd"], "planned_so_far_usd": y["revisedPlanUsd"]}
            for y in years if y["actualUsd"] is not None][-6:]


def get_project(args: dict) -> dict:
    if not _text(args, "project_id"):
        raise BadArgument("project_id is needed")
    ids = _ids(args)
    # The profile holds the closing date before the latest extensions; the catalog has the current one.
    closing, financing = facts.project(ids[0])["closingDate"], _rows("financing_view", ids)
    profile, packages = _rows("project_profile", ids)[:1], _packages(ids)
    loan, paid = (profile[0].get("commitment_usd") if profile else None), sum(f.get("disbursed_usd") or 0 for f in financing)
    return {"project": [{**r, "closing_date": closing, "closing": _closing(closing)} for r in profile],
            "paid_out_usd": round(paid, 2), "paid_out_percent_of_loan": round(100 * paid / loan) if loan else None,
            "packages": {"total": len(packages), "count_by_status": dict(Counter(p["status"] for p in packages).most_common())},
            "risks_by_level": list_risks({"project_id": ids[0]})["count_by_level"],
            "latest_ratings": {r["rating"]: r["value"] for r in sorted(_rows("project_rating", ids), key=lambda r: r["reported_on"] or "")},
            "financing": financing,
            "total_at_the_end_of_each_fiscal_year": _paid(ids), "changes": _rows("project_change", ids)[-LIMIT:]}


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
    status = _choice(args, "status", STATES)
    found = [r for r in _packages(_ids(args)) if (not status or r["status"] == status) and _within(r, args, "contract_value_usd")]
    found = _worded(found, _text(args, "text"), ("description", "reference"))
    return {"count_by_status": dict(Counter(r["status"] for r in found).most_common())} | _listing(found, args, "contract_value_usd", (
        "description", "status", "contract_value_usd", "estimated_usd", "method_code", "category", "first_notice_on",
        "signed_on", "package_id", "project_id"))


def get_package(args: dict) -> dict:
    wanted = _text(args, "package_id")
    if not wanted:
        raise BadArgument("package_id is needed")
    found = record.detail(wanted, 5)
    if not found:
        raise BadArgument(f"no such package: {wanted}. Find its package_id with search_packages")
    package = record.find(wanted)[0]
    steps = plans.milestones([package], facts.contracts([package["project_id"]]), date.today())
    gaps = record.actions(wanted) or {}
    return {"package": {k: found[k] for k in ("packageId", "projectName", "description", "methodCode", "status", "phase", "reason",
                                              "tenderStart", "awardDate", "contractEnd", "ageDays", "valueUsd")},
            "suppliers": [{k: c[k] for k in ("supplier_name", "amount_usd", "signed_on")}
                          for c in facts.contracts([package["project_id"]]) if c["package_id"] == wanted],
            "risks": [{"level": w["severity"], "risk": w["title"], "reason": w["reason"]} for w in found["warnings"]],
            "similar_packages": [{k: c[k] for k in ("packageId", "description", "tenderToAwardDays", "valueUsd", "reason")}
                                 for c in found["comparables"]],
            "blank_in_the_plan": [m["field"] for m in gaps.get("missing_fields", [])],
            "total": len(steps), "rows": [_step(m) for m in steps]}


STEP_STATES = {"overdue": "late", "due_since_plan": "date passed, not reported", "passed_no_award": "date passed, not reported",
               "upcoming": "upcoming", "done": "done", "closed": "cancelled", "date_not_reported": "done, date not reported",
               "no_date": "no date"}


def _step(m: dict, package: str | None = None) -> dict:
    late = m["daysLate"] if m["daysLate"] and m["daysLate"] > 0 else None
    return {**({"package": package} if package else {}), "step": m["name"], "status": STEP_STATES[m["status"]],
            "planned_on": m["plannedOn"], "actual_on": m["actualOn"], "days_late": late, "package_id": m["packageId"]}


def search_steps(args: dict) -> dict:
    """Steps that are not done yet, unless done ones are asked for."""
    status = _choice(args, "status", ("late", "upcoming", "done"))
    start, end = _text(args, "from_date"), _text(args, "to_date")
    ids = _ids(args)
    packages = plans.activities(ids)
    names = {p["package_id"]: p["description"] or p["reference"] for p in packages}
    found = []
    for m in plans.milestones(packages, facts.contracts(ids), date.today()):
        row, day = _step(m, names[m["packageId"]]), m["actualOn"] or m["plannedOn"] or ""
        if row["status"] in ((status,) if status else ("late", "upcoming", "date passed, not reported")) \
                and (not start or day >= start) and (not end or day[:len(end)] <= end):
            found.append(row)
    found = _worded(found, _text(args, "text"), ("package", "step"))
    found.sort(key=lambda r: r["actual_on"] or r["planned_on"] or "", reverse=status == "done")
    longest = max((r["days_late"] or 0 for r in found), default=0)
    return {**({"longest_delay_days": longest} if status == "late" else {}),
            **_shown(found, args, ("package", "step", "status", "planned_on", "actual_on", "days_late", "package_id"))}


# the rules in the words of the Risk pages
CAUSES = {"milestone_overdue": "Procurement step is late", "completion_overdue": "Contract not recorded as finished",
          "no_award_published": "No award published", "target_not_reached": "Project target not reached",
          "closing_date_passed": "Project past its closing date", "closing_date_near": "Project closes soon"}


def list_risks(args: dict) -> dict:
    """The fixed rules the Risk pages show: high first."""
    level, ids = _choice(args, "level", ("high", "medium", "low")), _ids(args)
    packages = plans.activities(ids)
    names = {p["package_id"]: p["description"] or p["reference"] for p in packages}
    today = date.today()
    projects = [facts.project(i) for i in ids]
    indicators = [{**i, "projectId": p} for p in ids for i in progress.indicators(p)]
    found = [{"level": w["severity"], "cause": CAUSES.get(w["rule"], w["title"]), "risk": w["title"], "package": names.get(w["packageId"]), "since": w["raisedOn"],
              "reason": w["reason"], "package_id": w["packageId"], "project_id": w["projectId"]}
             for w in rules.warnings(projects, packages, today, plans.milestones(packages, facts.contracts(ids), today), indicators)]
    if wanted := _text(args, "package_id"):
        found = [w for w in found if w["package_id"] == wanted]
    found = _worded(found, _text(args, "text"), ("cause", "risk", "package", "reason"))
    levels, causes = defaultdict(int), defaultdict(int)
    for w in found:
        levels[w["level"]] += 1
        if not level or w["level"] == level:
            causes[w["cause"]] += 1
    chosen = [w for w in found if not level or w["level"] == level]
    return {"count_by_level": dict(levels), "count_by_cause": dict(causes),
            **_shown(chosen, args, ("level", "cause", "risk", "package", "since", "reason", "package_id", "project_id"))}


def list_places(args: dict) -> dict:
    ids = _ids(args)
    found = [{**p, "place": p["name"]} for p in _rows("location_view", ids)]
    return {"site_progress": _rows("site_progress", ids),
            **_shown(found, args, ("place", "precision", "latitude", "longitude", "project_id"))}


def what_is_loaded(args: dict) -> dict:
    kinds = {"project_profile": "Projects", "financing_view": "Loans and grants", "package_view": "Packages with a public notice or award",
             "contract_view": "Contracts", "location_view": "Places", "plan_activity": "Procurement plan activities",
             "result_indicator": "Result indicators", "project_rating": "Ratings", "site_progress": "Site progress facts"}
    counts: dict[str, dict] = {}
    for s in records.sources():
        if s["dataset"] in kinds:
            held = counts.setdefault(kinds[s["dataset"]], {"dataset": kinds[s["dataset"]], "records": 0, "retrieved_on": s["retrievedOn"]})
            held["records"] += s["records"]
    return {"projects": [facts.summary(p) for p in facts.projects()[:LIMIT]], "total": len(counts), "rows": list(counts.values()),
            "can_answer": ["project dates, money and ratings", "packages, their steps and what is late", "contracts and suppliers",
                           "high, medium and low risks and what causes them", "which documents are public"]}


def search_contracts(args: dict) -> dict:
    supplier = _text(args, "supplier").lower()
    found = [r for r in _rows("contract_view", _ids(args))
             if supplier in str(r.get("supplier_name") or "").lower() and _within(r, args, "amount_usd")]
    found = _worded(found, _text(args, "text"), ("description", "supplier_name"))
    return _listing(found, args, "amount_usd", ("description", "supplier_name", "amount_usd", "signed_on", "method_code", "category",
                                                "supplier_country_code", "contract_id", "project_id"))


GROUPS = {"contracts": {"supplier": "supplier_name", "method": "method_code", "category": "category", "year": "signed_on"},
          "packages": {"method": "method_code", "category": "category", "status": "status", "year": "signed_on"}}


def summarize(args: dict) -> dict:
    dataset, group_by = _text(args, "dataset"), _text(args, "group_by")
    if group_by not in GROUPS.get(dataset, {}):
        raise BadArgument("dataset is contracts (group_by supplier, method, category, year) or packages "
                          "(group_by method, category, status, year)")
    table, money = "contract_view", "amount_usd" if dataset == "contracts" else "contract_value_usd"
    totals: dict[str, list] = defaultdict(lambda: [0, 0.0])
    for r in _packages(_ids(args)) if dataset == "packages" else _rows(table, _ids(args)):
        key = str(r.get(GROUPS[dataset][group_by]) or "not known")
        entry = totals[key[:4] if group_by == "year" else key]
        entry[0] += 1
        entry[1] += r.get(money) or 0
    ordered = sorted(totals.items(), key=(lambda i: i[0]) if group_by == "year" else (lambda i: (-i[1][1], i[0])))
    # The rows are the largest by value, so a question about numbers needs its own ranking of every group.
    by_count = sorted(((k, n) for k, (n, _) in totals.items() if k != "not known"), key=lambda i: (-i[1], i[0]))[:5]
    return {"total": sum(n for n, _ in totals.values()), "total_usd": round(sum(v for _, v in totals.values()), 2),
            "groups": len(ordered), "shown": min(len(ordered), LIMIT),
            "rows_are_ordered_by": group_by if group_by == "year" else "value_usd", "highest_counts_of_all": dict(by_count),
            "rows": [{group_by: key, "count": n, "value_usd": round(v, 2)} for key, (n, v) in ordered[:LIMIT]]}


def search_documents(args: dict) -> dict:
    """Titles, types and links only: what a document says is not loaded."""
    kind = _text(args, "doc_type").lower()
    found = _worded([r for r in _rows("document", _ids(args)) if kind in str(r["doc_type"]).lower()], _text(args, "text"), ("title", "doc_type"))
    found.sort(key=lambda r: r["published_on"] or "", reverse=True)
    return _shown(found, args, ("title", "doc_type", "published_on", "doc_id", "project_id", "url"))


# name: (function, title of the citation, dataset, what the model reads, arguments, required arguments)
FEW = {"limit": NUMBER}
FILTERS = {"project_id": TEXT, "text": TEXT, "method": TEXT, "category": TEXT, "min_usd": NUMBER, "max_usd": NUMBER, **FEW}
LOOKUPS = {
    "what_is_loaded": (what_is_loaded, "Loaded records", "plans",
                       "What PRISM holds and what it can answer. For a greeting, or a question about PRISM itself.", {}, ()),
    "list_projects": (list_projects, "Project records", "plans", "The loaded projects, with their ids, names and closing dates.",
                      {"text": TEXT, **FEW}, ()),
    "get_project": (get_project, "Project and financing records", "plans",
                    "One project, and the right start for any question about a project as a whole: dates, loan, amounts paid out, "
                    "packages by status, risks by level, ratings and changes. Needs the id from list_projects.", {"project_id": TEXT}, ("project_id",)),
    "project_progress": (project_progress, "Progress reports", "plans",
                         "One project's latest ratings, result indicators and site progress.", {"project_id": TEXT}, ("project_id",)),
    "search_packages": (search_packages, "Procurement package records", "plans",
                        "Procurement packages, largest first. text matches words of the description. status is active, finished, "
                        "stale (bids closed long ago, no award), planned or cancelled; method is a code such as RFB or QCBS.",
                        {**FILTERS, "status": TEXT}, ()),
    "get_package": (get_package, "Package record", "plans",
                    "One package: its state and why, dates, value, suppliers, every step planned and actual, its risks, similar "
                    "packages and blank plan fields. Find package_id with search_packages first.", {"package_id": TEXT}, ("package_id",)),
    "search_steps": (search_steps, "Procurement plan steps", "plans",
                     "Steps of packages (notice, bid opening, evaluation, signing, completion) with planned and actual dates. "
                     "status is late, upcoming or done; without it, all that are not done. Dates are YYYY-MM-DD.",
                     {"project_id": TEXT, "text": TEXT, "status": TEXT, "from_date": TEXT, "to_date": TEXT, **FEW}, ()),
    "list_risks": (list_risks, "Risks from fixed rules", "plans",
                   "Risks, the high ones first, with what causes each and counts by level and by cause. level is high, medium or low.",
                   {"project_id": TEXT, "package_id": TEXT, "level": TEXT, "text": TEXT, **FEW}, ()),
    "search_contracts": (search_contracts, "Contract records", "contracts", "Signed contracts, one by one, largest first. To rank or total suppliers, use summarize.",
                         {**FILTERS, "supplier": TEXT}, ()),
    "summarize": (summarize, "Totals", "contracts",
                  "Counts and value in US dollars, grouped. The rows are the largest by value; highest_counts_of_all ranks by number. total and total_usd cover all records, groups is how many groups there are. dataset: contracts (group_by supplier, method, category, year) or "
                  "packages (group_by method, category, status, year).",
                  {"dataset": TEXT, "group_by": TEXT, "project_id": TEXT}, ("dataset", "group_by")),
    "search_documents": (search_documents, "Project documents (titles only)", "plans",
                         "Which public documents a project has, with dates and links. Their contents are not loaded.",
                         {"project_id": TEXT, "text": TEXT, "doc_type": TEXT, **FEW}, ()),
    "list_places": (list_places, "Project places", "plans", "Where a project works, and the reported progress at its sites.",
                    {"project_id": TEXT, **FEW}, ()),
}


def _property(kind: dict, needed: bool) -> dict:
    """A model may send null for what it leaves out, and some gateways refuse that unless the schema allows it."""
    return dict(kind) if needed else {"type": [kind["type"], "null"]}


def schemas() -> list[dict]:
    # An argument that may be left out may also be null: some models send null, and some services then refuse the reply.
    return [{"type": "function", "function": {"name": name, "description": about, "parameters": {
                "type": "object", "properties": {k: _property(v, k in required) for k, v in args.items()}, "required": list(required)}}}
            for name, (_, _, _, about, args, required) in LOOKUPS.items()]


def run(name: str, args: dict) -> dict:
    if name not in LOOKUPS:
        raise BadArgument(f"no such lookup: {name}")
    return LOOKUPS[name][0](args)


def citation(name: str, args: dict, result: dict, number: int) -> dict:
    """What an answer points to when it uses this lookup."""
    _, title, dataset, *_ = LOOKUPS[name]
    used = ", ".join(str(v) if k.endswith("_id") else f"{k.replace('_', ' ')}: {v}" for k, v in args.items() if v not in (None, "") and k != "limit")
    query = None
    if name == "summarize":
        dataset = "contracts" if args.get("dataset") == "contracts" else "plans"
        query = {"dataset": dataset, "measure": "value_usd", "group_by": str(args.get("group_by"))}
    retrieved = max((s["retrievedOn"] for s in records.sources() if s["retrievedOn"]), default=None)
    return {"number": number, "source_type": "dataset", "title": f"{title}{f' ({used})' if used else ''}"[:300],
            "query": query, "as_of": retrieved, "rows_matched": result.get("total")}
