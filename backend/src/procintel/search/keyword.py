"""Search by words: projects, contracts, documents, suppliers, people and countries. There are no lessons loaded, and no
meaning-based search: a result matches when its own text holds the words."""
from __future__ import annotations

import re

from procintel.portfolio import records
from procintel.workspace import facts, store
from procintel.workspace.errors import no_data

KINDS = ("project", "contract", "document", "supplier", "lesson", "person", "country")
STOP = frozenset("the a an and or of in on for to is are was were do does did how what which who why when where long "
                 "take takes with about from by at be this that these those me show list find any".split())


def words_of(q: str) -> list[str]:
    all_words = re.findall(r"[^\W_]+", q.lower())
    return [w for w in all_words if w not in STOP and len(w) > 1] or all_words


def _rows(table: str, sql: str) -> list[dict]:
    return records.rows(sql) if facts.has_table(table) else []


def _item(kind: str, item_id: str, title: str, text: str, project_ids: list[str], **more) -> dict:
    return {"type": kind, "id": item_id, "title": title, "snippet": text[:240] or None, "original_language": None,
            "document_id": None, "_projects": project_ids, "_text": f"{item_id} {title} {text}".lower(), **more}


def _items(projects: dict[str, dict]) -> list[dict]:
    out = []
    for pid, p in projects.items():
        country = (p["country"] or {}).get("name") or ""
        out.append(_item("project", pid, p["name"] or pid,
                         " · ".join(x for x in (country, p["sector"], p["status"], p["implementingAgency"]) if x), [pid]))
    for c in _rows("contract_view", "SELECT contract_id, project_id, description, category, method_code, supplier_name, "
                                    "organisation_id, year(signed_on) AS year FROM contract_view"):
        out.append(_item("contract", c["contract_id"], c["description"] or c["contract_id"],
                         " · ".join(x for x in (c["supplier_name"], c["category"], c["method_code"]) if x),
                         [c["project_id"]], _method=c["method_code"], _category=c["category"], _year=c["year"]))
    for d in _rows("document", "SELECT doc_id, project_id, doc_type, title, year(published_on) AS year FROM document"):
        out.append(_item("document", d["doc_id"], d["title"] or d["doc_type"] or d["doc_id"], d["doc_type"] or "",
                         [d["project_id"]], document_id=d["doc_id"], _document_type=d["doc_type"], _year=d["year"]))
    suppliers: dict[str, dict] = {}
    for c in _rows("contract_view", "SELECT organisation_id, supplier_name, project_id FROM contract_view "
                                    "WHERE organisation_id IS NOT NULL"):
        held = suppliers.setdefault(c["organisation_id"], {"name": c["supplier_name"], "projects": [], "count": 0})
        held["projects"].append(c["project_id"])
        held["count"] += 1
    for key, s in suppliers.items():
        out.append(_item("supplier", key, s["name"] or key, "", sorted(set(s["projects"])),
                         counts={"contracts": s["count"]}))
    for t in _rows("project_team", "SELECT project_id, member_no, name, role FROM project_team WHERE name IS NOT NULL"):
        out.append(_item("person", f"{t['project_id']}:{t['member_no']}", t["name"], t["role"] or "", [t["project_id"]]))
    countries: dict[str, dict] = {}
    for pid, p in projects.items():
        if p["country"]:
            held = countries.setdefault(p["country"]["code"], {"name": p["country"]["name"], "projects": []})
            held["projects"].append(pid)
    for code, c in countries.items():
        out.append(_item("country", code, c["name"] or code, "", c["projects"], counts={"projects": len(c["projects"])}))
    return out


def _allowed(projects: dict[str, dict], filters: dict) -> set[str]:
    """The projects that pass the project filters."""
    themes = {p: " ".join(t["name"] for t in v.get("themes") or []).lower() for p, v in projects.items()}
    out = set()
    for pid, p in projects.items():
        country = p["country"] or {}
        if ((v := filters.get("country")) and v.lower() not in (str(country.get("code")).lower(), str(country.get("name")).lower())) \
                or ((v := filters.get("region")) and v.lower() not in str(country.get("region")).lower()) \
                or ((v := filters.get("sector")) and v.lower() not in str(p["sector"]).lower()) \
                or ((v := filters.get("theme")) and v.lower() not in themes[pid]):
            continue
        out.add(pid)
    return out


def _passes(item: dict, filters: dict) -> bool:
    """Filters on a property only some kinds have leave the other kinds out."""
    for name, key in (("method", "_method"), ("procurement_type", "_category"), ("document_type", "_document_type")):
        if (wanted := filters.get(name)) and wanted.lower() != str(item.get(key) or "").lower():
            return False
    return not (filters.get("year") and item.get("_year") != filters["year"])


def search(q: str, kind: str, filters: dict, cursor: str | None, limit: int) -> dict:
    for name in ("practice", "language"):
        if filters.get(name):
            raise no_data(name, f"no {name} is recorded on the loaded records")
    projects = {p["projectId"]: p for p in facts.projects()}
    allowed = _allowed(projects, filters)
    words = words_of(q)
    need = (len(words) + 1) // 2      # half the words, so that a full question still finds something
    scored = []
    for item in _items(projects):
        if not allowed.intersection(item["_projects"]) or not _passes(item, filters):
            continue
        hits = sum(w in item["_text"] for w in words)
        if hits and hits >= need:
            title = item["title"].lower()
            scored.append(((-hits, -sum(w in title for w in words), KINDS.index(item["type"]), item["title"], item["id"]),
                           item))
    found = [{k: v for k, v in item.items() if not k.startswith("_")} for _, item in sorted(scored, key=lambda x: x[0])]
    exact = next((i for i in found if i["type"] == "project" and i["id"].lower() == q.strip().lower()), None)
    counts: dict[str, int] = {}
    for item in found:
        counts[item["type"]] = counts.get(item["type"], 0) + 1
    chosen = found if kind == "all" else [i for i in found if i["type"] == kind]
    return {"exact_match": exact, "type_counts": counts, **store.page(chosen, cursor, limit)}
