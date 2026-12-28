"""Fetch a few real projects and their loans from the World Bank's public APIs into sample files.

    python -m prism_data.connectors.web_api tests/sample P179189 P175167

Only the fields the tables use are kept, so team members' names are never stored.
The full record is requested (fl=*): naming fields changes the shape of the sector lists.
sector1 to sector5 arrive as an object, or as "name!$!percent!$!code".
"""

import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

PROJECT_FIELDS = [
    "id", "project_name", "countrycode", "countryshortname", "regionname", "status", "boardapprovaldate", "closingdate",
    "lendinginstr", "totalamt", "pdo", "impagency", "borrower", "envassesmentcategorycode", "esrc_ovrl_risk_rate",
    "public_disclosure_date", "proj_last_upd_date", "sector1", "sector2", "sector3", "sector4", "sector5",
    "sector_namecode", "sector", "mjsector_namecode",
]
LOAN_DATASETS = {"IBRD": ("DS00047", "RS00047"), "IDA": ("DS00001", "RS00001")}


def get(url: str):
    return json.loads(subprocess.check_output(["curl", "-fsS", "--globoff", "--max-time", "60", url]))


def write(path: Path, rows: list[dict]) -> None:
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    path.write_text("".join(json.dumps({**row, "retrieved_at": stamp}, sort_keys=True) + "\n" for row in rows))


def main(out: Path, project_ids: list[str]) -> None:
    projects, loans = [], []
    for pid in project_ids:
        url = f"https://search.worldbank.org/api/v2/projects?format=json&id={quote(pid)}&fl=*"
        for found in get(url)["projects"].values():
            body = {key: found[key] for key in PROJECT_FIELDS if key in found}
            projects.append({"source": "projects_api", "source_ref": body["id"], "body": body})
        for financier, (dataset, resource) in LOAN_DATASETS.items():
            url = ("https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice"
                   f"?datasetId={dataset}&resourceId={resource}&type=json&top=100&skip=0&filter=project_id%3D'{quote(pid)}'")
            for row in get(url).get("data", []):
                ref = row.get("loan_number") or row.get("credit_number")
                loans.append({"source": f"finances_one.{dataset}", "source_ref": ref, "body": row})
    out.mkdir(parents=True, exist_ok=True)
    write(out / "projects.jsonl", projects)
    write(out / "loans.jsonl", loans)
    print(f"{len(projects)} projects, {len(loans)} loans and credits written to {out}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
