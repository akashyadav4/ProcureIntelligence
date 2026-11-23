"""One package for the API: the monitoring view of it plus where it is (country, value), its documents with links, and
comparable packages each with the reasons it is comparable.

Comparables come from the semantic search over package descriptions (procintel.prediction.similar) when it is available,
and otherwise from packages of the same group and method, those from the same country first. Either way every one carries
the reasons it was chosen, computed here from the facts both packages share.
"""
from __future__ import annotations

import math

from procintel.core import db
from procintel.ingestion import fx
from procintel.insights.dashboard import PROJECT_URL
from procintel.monitoring import cache, views
from procintel.projects.catalog import project_documents

VALUE_RATIO = 2.0         # values within this factor of each other count as similar
POOL = 200                # candidates read for the fallback


def _facts(con, package_id: str) -> dict:
    """Where the package is and what it is worth: country, sector, value in US dollars."""
    row = con.execute("""
        SELECT p.country_code, c.name, c.region, p.sector, k.price_amount, k.price_currency,
               year(coalesce(k.award_date::DATE, k.tender_start::DATE))
        FROM package k LEFT JOIN project p USING (project_id) LEFT JOIN country c ON c.country_code = p.country_code
        WHERE k.package_id = ?""", [package_id]).fetchone()
    if not row:
        return {"country": None, "sector": None, "valueUsd": None}
    code, name, region, sector, amount, currency, year = row
    value = fx.to_usd(amount, currency, year, fx.rates(con)) if amount else None
    return {"country": {"code": code, "name": name, "region": region} if code else None, "sector": sector,
            "valueUsd": round(value) if value and value > 0 else None}


def reasons(pkg: dict, other: dict, semantic: bool) -> list[str]:
    """Why `other` is comparable to `pkg`: the facts they share, most telling first."""
    out = []
    if other.get("countryCode") and other["countryCode"] == (pkg["country"] or {}).get("code"):
        out.append("same country")
    if other.get("method") and other["method"] == pkg["methodCode"]:
        out.append("same procurement method")
    out.append("same kind of purchase")                    # the group is always the same: both searches filter on it
    a, b = pkg.get("valueUsd"), other.get("valueUsd")
    if a and b and max(a, b) / min(a, b) <= VALUE_RATIO:
        out.append("similar value")
    if semantic:
        out.append("similar description")
    return out


def _fallback(con, pkg: dict, k: int) -> list[dict]:
    """Same group and method, the same country first, those with a known award time before those without."""
    rows = con.execute("""
        SELECT k.package_id, k.project_id, coalesce(p.name, ''), coalesce(p.country_code, ''), k.method_code, k.description,
               k.tender_to_award_days, k.price_amount, k.price_currency, year(k.award_date::DATE), k.rebid_evidence
        FROM package k LEFT JOIN project p USING (project_id)
        WHERE k.proc_group = ? AND k.method_code = ? AND k.package_id <> ?
        ORDER BY (coalesce(p.country_code, '') = ?) DESC, (k.tender_to_award_days IS NULL), k.award_date DESC NULLS LAST
        LIMIT ?""", [pkg["procGroup"], pkg["methodCode"], pkg["packageId"], (pkg["country"] or {}).get("code") or "", k]).fetchall()
    table = fx.rates(con)
    out = []
    for pid, proj, name, cc, method, desc, days, amount, cur, year, rebid in rows:
        usd = fx.to_usd(amount, cur, year, table) if amount else None
        out.append({"packageId": pid, "projectId": proj, "projectName": name, "countryCode": cc, "method": method or "",
                    "description": desc, "tenderToAwardDays": days, "valueUsd": round(usd) if usd and usd > 0 else None,
                    "rebid": rebid is not None})
    return out


def comparables(con, pkg: dict, similar, k: int = 5) -> list[dict]:
    """Up to k packages like `pkg`, closest first, each with `reasons` and `reason`."""
    found, semantic = [], False
    if similar is not None and similar.available() and (pkg.get("description") or "").strip():
        found = [c for c in similar.search(pkg["description"], pkg["procGroup"], k + 1) if c["packageId"] != pkg["packageId"]][:k]
        semantic = bool(found)
    if not found:
        found = _fallback(con, pkg, k)
    for c in found:
        c["reasons"] = reasons(pkg, c, semantic)
        c["reason"] = "Comparable: " + ", ".join(c["reasons"]) + "."
    return found


def get_package(package_id: str, similar=None, k: int = 5) -> dict | None:
    """The package, or None when there is no such package. Kept briefly (monitoring.cache): the similarity search and the forecast are the cost."""
    return cache.memo("package-page", (package_id, k, similar is None), lambda: _get_package(package_id, similar, k))


def _get_package(package_id: str, similar, k: int) -> dict | None:
    base = views.package(package_id)
    if base is None:
        return None
    con = db.connect(read_only=True)
    try:
        facts = _facts(con, package_id)
        documents = project_documents(con, base["projectId"])
        out = {**base, "country": facts["country"], "valueUsd": facts["valueUsd"], "documents": documents,
               "projectUrl": PROJECT_URL.format(base["projectId"])}
        out["comparables"] = comparables(con, out | {"sector": facts["sector"]}, similar, k)
    finally:
        con.close()
    return out
