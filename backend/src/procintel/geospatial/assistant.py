"""The map agent. It reads the question with fixed rules (no language model is set up), changes the map through the same
filters as the panel, and answers only from the loaded records. What it does not understand it asks about.
"""
from __future__ import annotations

import re
from datetime import date

from procintel.geospatial import explorer, filters, implementation, places, sources
from procintel.portfolio import progress, records
from procintel.projects import catalog

STAGE = {"awarded": r"\bawarded\b|\bsigned contracts?\b", "planned": r"\bplanned (?:packages|activities|procurement)\b|\bnot started\b",
         "open": r"\bopen (?:packages|tenders|bids|procurement)\b|\bunder procurement\b|\bongoing procurement\b",
         "cancelled": r"\bcancell?ed\b|\bterminated\b"}
CATEGORY = {"Works": r"\bworks\b|\bconstruction\b", "Goods": r"\bgoods\b|\bsupplies\b",
            "Consultant Services": r"\bconsult\w*\b", "Non-consulting Services": r"\bnon-consult\w*\b"}
METHOD = {"RFB": r"\brfb\b|\brequests? for bids?\b", "RFQ": r"\brfq\b|\brequests? for quotations?\b", "QCBS": r"\bqcbs\b",
          "DIR": r"\bdirect (?:selection|contract\w*)\b", "INDV": r"\bindividual consultants?\b"}
SUBJECT = {"packages": r"\bpackages?\b|\bprocurement activit\w+\b|\btenders?\b", "suppliers": r"\bsuppliers?\b|\bcontractors?\b",
           "events": r"\bevents?\b|\brestructur\w+\b", "locations": r"\blocations?\b|\bsites?\b", "countries": r"\bcountr(?:y|ies)\b",
           "regions": r"\bregions?\b", "projects": r"\bprojects?\b"}
COLOUR = {"stage": "stage", "category": "category", "method": "method", "risk": "severity", "severity": "severity", "warning": "severity",
          "agency": "agency", "sector": "sector", "progress": "implementationStatus", "implementation": "implementationStatus",
          "status": "projectStatus"}
UNITS = {"k": 1e3, "thousand": 1e3, "m": 1e6, "million": 1e6, "bn": 1e9, "billion": 1e9}
EXAMPLES = ["Show works packages above 1 million", "How much has been disbursed?", "Colour packages by stage", "Clear the filters"]


def _amount(number: str, unit: str | None) -> float:
    return float(number.replace(",", "")) * UNITS.get((unit or "").lower(), 1)


def _conditions(text: str, place_names: list[str], sectors: list[str], country: dict[str, str]) -> list[dict]:
    out = []
    for field, table in (("stage", STAGE), ("category", CATEGORY), ("method", METHOD)):
        hits = [value for value, pattern in table.items() if re.search(pattern, text)]
        if field == "category" and "Non-consulting Services" in hits and "Consultant Services" in hits:
            hits.remove("Consultant Services")
        if hits:
            out.append({"field": field, "op": "is", "value": hits})
    money = r"(?:us)?\$?\s*([\d,]*\d(?:\.\d+)?)\s*(k|thousand|m|million|bn|billion)?\b"
    if hit := re.search(rf"\bbetween {money} and {money}", text):
        out.append({"field": "valueUsd", "op": "between", "value": sorted((_amount(*hit.groups()[:2]), _amount(*hit.groups()[2:])))})
    elif hit := re.search(rf"\b(?:above|over|more than|at least|greater than) {money}", text):
        out.append({"field": "valueUsd", "op": "at_least", "value": _amount(*hit.groups())})
    elif hit := re.search(rf"\b(?:below|under|less than|at most) {money}", text):
        out.append({"field": "valueUsd", "op": "at_most", "value": _amount(*hit.groups())})
    if hit := re.search(r"\bsigned (in|since|after|before) (20\d{2})\b", text):
        word, year = hit.groups()
        out.append({"field": "signedOn", "op": "between", "value": [f"{year}-01-01", f"{year}-12-31"]} if word == "in" else
                   {"field": "signedOn", "op": "on_or_before", "value": f"{int(year) - 1}-12-31"} if word == "before" else
                   {"field": "signedOn", "op": "on_or_after", "value": f"{int(year) + (word == 'after')}-01-01"})
    if hit := re.search(r"\b(high|medium|low)(?:[ -](?:risk|severity|priority))", text):
        out.append({"field": "severity", "op": "is", "value": [hit.group(1)]})
    elif re.search(r"\b(overdue|delayed|late|warnings?|at risk)\b", text):
        out.append({"field": "severity", "op": "is", "value": ["high", "medium", "low"]})
    if place_names:
        out.append({"field": "place", "op": "is", "value": place_names})
    if hits := [s for s in sectors if s.lower() in text]:
        out.append({"field": "sector", "op": "is", "value": hits})
    if hits := [code for code, name in country.items() if re.search(rf"\b{re.escape(name.lower())}\b", text)]:
        out.append({"field": "country", "op": "is", "value": hits})
    return out


def _reply(answer: str, **more) -> dict:
    base = {"answer": answer, "basis": "rules", "clarification": None, "mapChanges": None, "customFilters": [], "sources": [],
            "analysis": None, "summary": None, "documents": [], "limitations": []}
    return {**base, **more}


def _project(state: dict, text: str) -> dict | None:
    if hit := re.search(r"\bp\d{6}\b", text):
        return catalog.get_project(hit.group(0).upper())
    if state.get("projectId"):
        return catalog.get_project(state["projectId"])
    found = catalog.list_projects(limit=2)["projects"]
    return found[0] if len(found) == 1 else None


def ask(username: str, question: str, state: dict | None = None, source_ids: list[str] | None = None, today: date | None = None) -> dict:
    """`state` is the current map: subject, rules, projectId, colourBy, sizeBy."""
    state, text = state or {}, " ".join(question.lower().split())
    state["rules"] = filters.check(state.get("rules") or [])
    attached = []
    for source_id in source_ids or []:
        found = sources.catalog(username, source_id)
        if not found:
            return _reply(f"I cannot find the source {source_id}.", clarification="Which source did you mean?")
        attached += found["sources"]
    if re.search(r"\b(clear|reset|remove)\b.*\b(filters?|map|everything|all)\b", text):
        return _reply("The filters are cleared.", mapChanges={"rules": [], "subject": "projects"})
    project = _project(state, text)
    # only places whose name occurs in the question
    scope, params = ("AND project_id = ?", [project["projectId"]]) if project else ("", [])
    locations = records.rows(f"SELECT location_id, name FROM location_view WHERE contains(?, {places.SHORT}) {scope} ORDER BY ALL",
                             [text, *params])
    named = [x for x in locations if re.search(rf"\b{re.escape(places.short(x['name']))}\b", text)]
    if attached:
        return _attached(attached)
    if project:
        for intent in (_physical, _money, _results, _dates):
            if answer := intent(text, project, named, today):
                return answer
    return _map(text, state, sorted({x["name"] for x in named}), today)


def _attached(attached: list[dict]) -> dict:
    parts = []
    for s in attached:
        links = ", ".join(s["projectIds"]) or "no known project"
        parts.append(f"{s['title']}: {s['records'] or 'no'} records, linked to {links}, "
                     f"{'with' if s['hasLocation'] else 'without'} locations")
    return _reply("; ".join(parts) + ". The map is unchanged.", sources=attached,
                  clarification="Should it be shown as a layer, or used as a filter? Name the field to use.",
                  limitations=[limit for s in attached for limit in s["limitations"]]
                  + ["The meaning of an attached document is not analysed: no language model is set up."])


def _physical(text: str, project: dict, named: list[dict], today: date | None) -> dict | None:
    if not re.search(r"\b(progress\w*|physical|implementation|how far|constructed|built|site status|latest (?:development|update)s?)\b", text) \
            or re.search(r"\bcolou?r\b|\bfinancial\b|\bdisburse", text):
        return None
    view = implementation.view(project["projectId"], today=today)
    latest = view["latestDevelopment"]
    if not latest:
        return _reply("No progress report is loaded for this project.", limitations=["Unknown is not zero progress."])
    ids = {x["location_id"] for x in named}
    chosen = [o for o in latest["observations"] if (o["locationId"] in ids if ids else o["isWholeProject"])]
    where = " and ".join(sorted({x["name"] for x in named})) or "the whole project"
    limits = ["These are statements in World Bank documents, not site inspections."]
    if chosen:
        lines = [f"{o['activity']}: " + (f"{o['percent']:g}%" if o["percent"] is not None else o["status"].replace("_", " "))
                 + f" (as of {o['observedOn']})" for o in sorted(chosen, key=lambda o: o["observedOn"], reverse=True)]
        answer = f"Reported physical progress for {where}. " + "; ".join(lines) + "."
    else:
        answer = f"No public document in the loaded set states physical progress for {where}."
        limits.append("Unknown is not zero progress.")
    if not ids:
        answer += f" The latest report ({latest['reportedOn']}) rates implementation progress {view['overview']['status']}."
    used = {o["evidenceId"] for o in chosen} | {latest["evidenceId"]}
    return _reply(answer, mapChanges={"projectId": project["projectId"], "view": "implementation", "subject": "locations",
                                      "colourBy": "implementationStatus", "selectedLocationIds": sorted(ids)},
                  analysis={"observations": chosen, "ratings": view["overview"]["ratings"]}, documents=records.documents(used),
                  limitations=limits)


def _money(text: str, project: dict, named: list[dict], today: date | None) -> dict | None:
    if not re.search(r"\bdisburs\w*|\bspent\b|\bpaid out\b|\bfinancial progress\b", text):
        return None
    d = progress.disbursement([project["projectId"]])[0]
    if d["actualToDateUsd"] is None:
        return _reply("No loan balance is loaded for this project.")
    answer = f"US${d['actualToDateUsd'] / 1e6:,.1f} million was disbursed by {d['asOf']}."
    if d["plannedUsd"]:
        answer += (f" On {d['comparedOn']} it was US${d['actualUsd'] / 1e6:,.1f} million against a revised plan of "
                   f"US${d['plannedUsd'] / 1e6:,.1f} million.")
    return _reply(answer, analysis={"disbursement": d}, documents=records.documents({y["evidenceId"] for y in d["byFiscalYear"]}),
                  limitations=["Disbursement is money paid out, not physical progress."])


def _results(text: str, project: dict, named: list[dict], today: date | None) -> dict | None:
    found = progress.indicators(project["projectId"])
    words = [set(re.findall(r"[a-z]{5,}", i["name"].lower())) for i in found]
    common = {w for w in set().union(*words) if sum(w in own for own in words) * 4 > len(words)}     # these tell no result apart
    asked = set(re.findall(r"[a-z]{5,}", text)) - {"about", "which", "where", "project", "projects", "people", "there", "shows",
                                                   "target", "targets", "indicator", "indicators", "results", "result", "provided", "under"} - common
    if re.search(SUBJECT["packages"] + "|" + SUBJECT["suppliers"], text):
        return None
    counting = re.search(r"\bhow (?:many|much)\b", text)
    general = re.search(r"\b(indicators?|targets?|results?)\b", text)
    hits = [i for i in found if sum(w in i["name"].lower() for w in asked) >= (1 if general or counting else 2)]
    if not general and not (hits and re.search(r"\bhow many\b|\bhow much\b|\bwhat\b", text)):
        return None
    if general and not hits:
        hits = [i for i in found if i["met"] is False] if re.search(r"\b(missed|not (?:met|reached)|behind|short)\b", text) else found
    if not hits:
        return _reply("No loaded indicator matches that.", clarification="Which result do you mean?")
    lines = [f"{i['name']}: {i['actual']:g} of {i['planned']:g}" + (f" {i['unit']}" if i["unit"] not in (None, "Number") else "")
             for i in hits if i["actual"] is not None and i["planned"] is not None]
    met = sum(1 for i in found if i["met"])
    return _reply(f"Progress report {found[0]['reportNo']} of {found[0]['reportedOn']}: {met} of {len(found)} end targets reached. "
                  + "; ".join(lines[:6]) + ("; and more in the analysis." if len(lines) > 6 else "."),
                  analysis={"indicators": hits}, documents=records.documents({i["evidenceId"] for i in hits}))


def _dates(text: str, project: dict, named: list[dict], today: date | None) -> dict | None:
    if not re.search(r"\bclos(?:e|es|ing)\b|\bend date\b|\bextended\b", text):
        return None
    moves = [c for c in progress.changes([project["projectId"]]) if c["type"] == "closing_date"]
    answer = f"The closing date is {project['closingDate']}."
    if moves:
        answer += " " + ". ".join(m["description"] + f" (reported {m['changedOn']})" for m in moves) + "."
    return _reply(answer, analysis={"projectChanges": moves}, documents=records.documents({m["evidenceId"] for m in moves}))


def _map(text: str, state: dict, place_names: list[str], today: date | None) -> dict:
    sectors = [r["sector"] for r in records.rows("SELECT DISTINCT sector FROM map_project WHERE sector IS NOT NULL ORDER BY 1")]
    countries = records.rows("SELECT DISTINCT country_code, country_name FROM map_project WHERE country_name IS NOT NULL ORDER BY 1")
    conditions = _conditions(text, place_names, sectors, {c["country_code"]: c["country_name"] for c in countries})
    changes: dict = {}
    if hit := re.search(r"\bcolou?r(?:ed)?\b.*\bby (?:the )?(?:\w+ )?(\w+)", text):
        colour = next((v for k, v in COLOUR.items() if re.search(rf"\bby\b.*\b{k}", text)), None)
        if not colour:
            return _reply(f"I cannot colour the map by {hit.group(1)}.", clarification="Use stage, category, method, severity, "
                          "agency, sector or implementation progress.")
        changes["colourBy"] = colour
    if re.search(r"\bsize\b.*\b(value|amount)\b", text):
        changes["sizeBy"] = "valueUsd"
    subject = next((s for s, pattern in SUBJECT.items() if re.search(pattern, text)), None)
    if not conditions and not changes and (hit := re.match(r"(?:show|find|list|search)(?: me)?(?: the| all)? (.{3,60})$", text)) \
            and (not subject or subject == "locations"):
        words = [hit.group(1), hit.group(1).rstrip("s")]
        said = [{"field": "description", "op": "contains", "value": words}]
        with explorer.select(custom=[{"conditions": said}], today=today) as s:
            if s.matches("packages")["total"]:
                conditions, subject = said, "packages"
    if not conditions and not changes and not subject:
        return _reply("I did not understand that as a filter, a map change or a question about the loaded records.",
                      clarification="Try one of: " + "; ".join(EXAMPLES) + ".")
    if changes.get("colourBy") and changes["colourBy"] not in explorer.COLOURS.get(subject or state.get("subject") or "projects", []):
        subject = next(s for s, options in explorer.COLOURS.items() if changes["colourBy"] in options)
    if not subject and any(filters.FIELDS[c["field"]][1] == "package" for c in conditions):
        subject = "packages"
    subject = subject or state.get("subject") or "projects"
    question_only = bool(re.match(r"(how many|how much|is there|are there|what|which|who)\b", text)) and "colourBy" not in changes
    kept = [] if question_only else [r for r in state.get("rules") or [] if r.get("name") != "From chat"]
    rule = [{"name": "From chat", "match": "all", "enabled": True, "conditions": conditions}] if conditions else []
    with explorer.select({"project": state["projectId"]} if state.get("projectId") else None, kept + rule, today=today) as s:
        found = s.matches(subject, limit=500)
    names, total = [name for _, name, _ in found["items"][:5]], found["total"]
    what = {"countries": "country", "regions": "region"}.get(subject, subject[:-1]) if total == 1 else subject
    answer = f"{total} {what} match{'es' if total == 1 else ''}." if conditions else f"The map shows {total} {what}."
    if question_only and names:
        answer += " First: " + "; ".join(str(n) for n in names) + "."
    if "colourBy" in changes:
        answer += f" Coloured by {changes['colourBy']}."
    limits = []
    if place_names:
        limits.append("Packages are related to a place by their description or by their agency, not by a work site.")
    if any(c["field"] == "severity" for c in conditions):
        limits.append("Warnings come from fixed rules and ask someone to look. They are not findings.")
    if any(c["field"] == "valueUsd" for c in conditions):
        limits.append("The value is the awarded amount, or the plan's estimate when nothing is awarded.")
    return _reply(answer, mapChanges=None if question_only else {**changes, "subject": subject, "rules": kept + rule},
                  customFilters=rule, summary={"entityType": subject, "total": total, "matchingIds": [i for i, _, _ in found["items"]],
                                               "mapped": found["mapped"], "unmapped": total - found["mapped"]},
                  limitations=limits)
