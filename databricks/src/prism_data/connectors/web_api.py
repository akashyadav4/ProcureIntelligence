"""Fetch a few real projects and their loans from the World Bank's public APIs into sample files.

    python -m prism_data.connectors.web_api tests/sample P156634
    python -m prism_data.connectors.web_api /some/private/folder P156634 --with-team-names

Only the fields the tables use are kept. Contact details and notice text are never stored, and the names of individual
consultants are removed. Team lead names are replaced by made-up ones unless --with-team-names is given: use that only
for data that stays in your own workspace, never for the sample committed to the repository.
The full record is requested (fl=*): naming fields changes the shape of the sector lists.
sector1 to sector5 arrive as an object, or as "name!$!percent!$!code".
"""

import json
import re
import subprocess
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

PROJECT_FIELDS = [
    "id", "project_name", "countrycode", "countryshortname", "regionname", "status", "boardapprovaldate", "closingdate",
    "lendinginstr", "totalamt", "pdo", "impagency", "borrower", "envassesmentcategorycode", "esrc_ovrl_risk_rate",
    "public_disclosure_date", "proj_last_upd_date", "sector1", "sector2", "sector3", "sector4", "sector5",
    "sector_namecode", "sector", "mjsector_namecode", "theme_list",
]
NOTICE_FIELDS = ["id", "project_id", "notice_type", "notice_status", "notice_version_no", "noticedate", "submission_deadline_date",
                 "bid_reference_no", "bid_description", "procurement_group", "procurement_method_code", "project_ctry_code",
                 "notice_lang_name"]
# our column name -> the projects API's field name
LOCATION_FIELDS = {"GEO Loc ID": "geo_loc_id", "Place ID": "place_id", "WBG Country Key": "wbg_cntry_key",
                   "GEO Loc Name": "geo_loc_name", "GEO Latitude Number": "geo_latitude_nbr",
                   "GEO Longitude Number": "geo_longitude_nbr", "Admin Unit1 Name": "admin_unit1_name",
                   "Admin Unit2 Name": "admin_unit2_name"}
LOAN_DATASETS = {"IBRD": ("DS00047", "RS00047"), "IDA": ("DS00001", "RS00001")}


# words that mark a supplier as an organisation; a consultant or direct award without one is treated as a person
COMPANY = re.compile(r"LTD|LIMITED|COMPANY|\bCO\b|ENTERPRISE|GROUP|ENGINEER|CONSTRUCT|CONSULT|SERVICE|SUPPL|CONTRACTOR|"
                     r"INVESTMENT|AGENC|INTERNATIONAL|SOLUTION|ASSOCIATE|\bJV\b|JOINT|CORP|\bINC\b|TRADING|HOLDING|INSTITUTE|"
                     r"UNIVERSITY|SYSTEM|TECH|WORKS|BUILDER|MOTORS|BANK|INSURANCE|MEDIA|COMMUNICATION|PRESS|STUDIO|S\.?R\.?[LI]|"
                     r"PARTNERS|LLP|PLC|GMBH|PVT|CENTRE|ARCHITECT|SURVEY|VENTURE|HARDWARE|MONGERS|LINKS|TRADELINK|CAPITAL", re.I)


def is_person(row: dict, sole: bool) -> bool:
    method = (row.get("procurement_method") or "").lower()
    if "individual" in method:
        return True
    if not sole:   # one of several suppliers: a consortium of firms
        return False
    consulting = row.get("procurement_category") == "Consultant Services" or method == "direct selection"
    return consulting and not COMPANY.search(row.get("supplier") or "")


def get(url: str):
    return json.loads(subprocess.check_output(["curl", "-fsS", "--globoff", "--max-time", "60", url]))


def write(path: Path, rows: list[dict]) -> None:
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    path.write_text("".join(json.dumps({**row, "retrieved_at": stamp}, sort_keys=True) + "\n" for row in rows))


def team(found: dict, real: bool) -> list[dict]:
    """Team leads as [{name, email}]. The source writes "upi$name$email"."""
    leads = [(d.split("$") + ["", ""])[1:3] for d in found.get("team_lead_details", [])]
    if not real:
        leads = [[f"MADE-UP Team Lead {chr(65 + i)}", f"team.lead.{chr(97 + i)}@example.com"] for i in range(len(leads))]
    return [{"name": name, "email": email.lower()} for name, email in leads]


def fetch_locations(pid: str) -> list[dict]:
    """The project's places. Only the v3 projects API returns them."""
    found = get(f"https://search.worldbank.org/api/v3/projects?format=json&id={quote(pid)}&fl=id,geo_locations")
    places = (found.get("projects") or {}).get(pid, {}).get("geo_locations") or []
    return [{"source": "projects_api.geo_locations", "source_ref": f"{pid}:{place.get('geo_loc_id')}",
             "body": {"Project ID": pid, **{ours: place.get(theirs) or "" for ours, theirs in LOCATION_FIELDS.items()}}}
            for place in places]


def fetch_notices(pid: str) -> list[dict]:
    rows, offset = [], 0
    while True:
        page = get("https://search.worldbank.org/api/v2/procnotices?format=json"
                   f"&project_id={quote(pid)}&fl=*&rows=500&os={offset}")
        found = page.get("procnotices", [])
        found = list(found.values()) if isinstance(found, dict) else found
        for notice in found:
            body = {key: notice[key] for key in NOTICE_FIELDS if notice.get(key) not in (None, "")}
            if body.get("procurement_method_code") == "INDV":
                body.pop("bid_description", None)   # may name the person
            rows.append({"source": "procnotices", "source_ref": body["id"], "body": body})
        offset += len(found)
        if not found or offset >= int(page.get("total", 0)):
            return rows


def fetch_awards(pid: str) -> list[dict]:
    rows, offset = [], 0
    while True:
        data = get("https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice?datasetId=DS00005&resourceId=RS00005"
                   f"&type=json&top=1000&skip={offset}&filter=project_id%3D'{quote(pid)}'").get("data", [])
        suppliers = Counter(row.get("wb_contract_number") for row in data)
        for row in data:
            if is_person(row, suppliers[row.get("wb_contract_number")] == 1):
                row = {**row, "supplier": None, "supplier_id": None, "contract_description": None,
                       "borrower_contract_reference_number": None, "is_individual": True}
            ref = f"{row.get('wb_contract_number')}:{len(rows)}"
            rows.append({"source": "finances_one.DS00005", "source_ref": ref, "body": row})
        offset += len(data)
        if len(data) < 1000:
            return rows


def main(out: Path, project_ids: list[str], real_team: bool = False) -> None:
    projects, loans, locations, notices, awards = [], [], [], [], []
    for pid in project_ids:
        url = f"https://search.worldbank.org/api/v2/projects?format=json&id={quote(pid)}&fl=*"
        for found in get(url)["projects"].values():
            body = {key: found[key] for key in PROJECT_FIELDS if key in found}
            body["team_leads"] = team(found, real_team)
            projects.append({"source": "projects_api", "source_ref": body["id"], "body": body})
        for financier, (dataset, resource) in LOAN_DATASETS.items():
            url = ("https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice"
                   f"?datasetId={dataset}&resourceId={resource}&type=json&top=100&skip=0&filter=project_id%3D'{quote(pid)}'")
            for row in get(url).get("data", []):
                ref = row.get("loan_number") or row.get("credit_number")
                loans.append({"source": f"finances_one.{dataset}", "source_ref": ref, "body": row})
        locations += fetch_locations(pid)
        notices += fetch_notices(pid)
        awards += fetch_awards(pid)
    out.mkdir(parents=True, exist_ok=True)
    for name, rows in (("projects", projects), ("loans", loans), ("locations", locations), ("notices", notices), ("awards", awards)):
        write(out / f"{name}.jsonl", rows)
    print(f"{len(projects)} projects, {len(loans)} loans and credits, {len(locations)} locations, "
          f"{len(notices)} notices, {len(awards)} contract award rows written to {out}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--with-team-names"]
    main(Path(args[0]), args[1:], real_team="--with-team-names" in sys.argv)
