"""Read projects' public World Bank documents and loan history into sample files.

    python -m prism_data.connectors.documents tests/sample P156634 [P149990 ...] --cache /some/folder

Rows of other projects already in the files are kept; those of the projects named are replaced.

Needs pdfplumber. Procurement plans, progress reports (ISRs) and restructuring papers are PDFs whose tables have ruled
lines, so each cell is read on its own. Nothing is guessed: a cell that cannot be read stays empty.
Staff names in the documents are not kept.
"""

import argparse
import json
import re
import subprocess
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from urllib.parse import quote

from prism_data.connectors.web_api import get, write

CLIENT = "procintel-prototype/0.1 (research)"
SITE_FACTS = Path(__file__).with_name("site_facts.json")
AGENCY_AREAS = Path(__file__).with_name("agency_areas.json")
LOAN_HISTORY = [("DS00975", "RS00905", "loan_number"), ("DS00976", "RS00906", "credit_number")]
LOAN_FIELDS = ("credit_number", "loan_number", "project_id", "end_of_period", "credit_status", "loan_status", "disbursed_amount_us_",
               "disbursed_amount", "undisbursed_amount_us_", "undisbursed_amount", "cancelled_amount_us_", "cancelled_amount")
PLAN, REPORT, PAPER = "Procurement Plan", "Implementation Status and Results Report", "Project Paper"

# header of a plan column (letters only, lower case, as it starts) -> our milestone; the order is the order of the steps
MILESTONES = [
    ("termsofreference", "terms_of_reference"), ("expressionofinterest", "expression_of_interest"),
    ("shortlistanddraft", "shortlist_draft_rfp"), ("requestforproposalsasissued", "rfp_issued"),
    ("draftprequalification", "prequalification_documents"), ("prequalificationevalu", "prequalification_evaluation"),
    ("draftbiddingdocum", "draft_documents"), ("specificprocurement", "notice"), ("biddingdocumentsas", "documents_issued"),
    ("proposalsubmission", "opening"), ("openingoftechnical", "opening"), ("bidevaluationreport", "evaluation"),
    ("evaluationoftechnical", "technical_evaluation"), ("combinedevaluation", "combined_evaluation"),
    ("invitationtoidentified", "invitation_to_consultant"), ("draftnegotiated", "draft_negotiated_contract"),
    ("signedcontract", "signing"), ("contractcompletion", "completion"),
]
FIELDS = {"activityreference": "reference", "component": "component", "reviewtype": "review_type", "method": "method",
          "marketapproach": "market_approach", "estimatedamount": "estimated_usd", "actualamount": "actual_usd",
          "processstatus": "status"}
SECTIONS = {"WORKS": "Works", "GOODS": "Goods", "NON CONSULTING SERVICES": "Non-consulting Services",
            "CONSULTING FIRMS": "Consultant Services", "INDIVIDUAL CONSULTANTS": "Consultant Services"}
RATINGS = ("Highly Satisfactory|Moderately Satisfactory|Moderately Unsatisfactory|Highly Unsatisfactory|Unsatisfactory|"
           "Satisfactory|Substantial|Moderate|High|Low")


def letters(text: str | None) -> str:
    return re.sub(r"[^a-z]", "", (text or "").lower())


def joined(text: str | None) -> str:
    """A date, amount or reference that was wrapped inside its cell."""
    return re.sub(r"\s+", "", text or "")


def words(text: str | None) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def iso(text: str | None) -> str | None:
    text = joined(text)
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return text
    for form, shown in (("%d-%b-%Y", "%Y-%m-%d"), ("%b/%Y", "%Y-%m")):      # a month stays a month
        try:
            return datetime.strptime(text, form).strftime(shown)
        except ValueError:
            pass
    return None


STATUSES = {re.sub(r"[^a-z]", "", s.lower()): s for s in (
    "Completed", "Canceled", "Signed", "Terminated", "Pending Implementation", "Under Implementation", "Under Review")}
METHODS = {re.sub(r"[^a-z]", "", s.lower()): s for s in (
    "Request for Bids", "Request for Quotations", "Quality And Cost-Based Selection", "Individual Consultant Selection",
    "Direct Selection", "Consultant Qualification Selection", "Least Cost Selection", "Request for Proposals",
    "Quality Based Selection", "Fixed Budget Selection")}
MARKETS = {re.sub(r"[^a-z]", "", s.lower()): s for s in (
    "Open - National", "Open - International", "Direct - National", "Direct - International", "Limited - National", "Limited - International", "Open", "Limited", "Direct")}


def known(text: str | None, names: dict[str, str]) -> str | None:
    """A value from a fixed list, whatever the line breaks; as written when it is not in the list."""
    return names.get(letters(text)) or words(text) or None


def mended(text: str | None, vocabulary: set[str]) -> str:
    """Words that the narrow columns of a plan broke in two, put together when that gives a word used elsewhere."""
    out: list[str] = []
    for token in words(text).split():
        whole = letters(out[-1] + token) if out else ""
        if out and out[-1][-1].isalpha() and token[0].isalpha() and whole in vocabulary and not (letters(out[-1]) in vocabulary and letters(token) in vocabulary):
            out[-1] += token
        else:
            out.append(token)
    return " ".join(out)


def number(text: str | None) -> float | None:
    text = joined(text).replace(",", "")
    return float(text) if re.fullmatch(r"-?\d+(\.\d+)?", text) else None


def word_list(reports: list[Path], notices: Path) -> set[str]:
    import pdfplumber
    text = notices.read_text() if notices.exists() else ""
    for path in reports:
        with pdfplumber.open(path) as pdf:
            text += "\n".join(p.extract_text() or "" for p in pdf.pages)
    return {w.lower() for w in re.findall(r"[A-Za-z]{2,}", text)}


def list_documents(pid: str) -> list[dict]:
    found, offset = [], 0
    while True:
        page = get(f"https://search.worldbank.org/api/v3/wds?format=json&rows=100&os={offset}&projectid={quote(pid)}"
                   "&fl=docdt,docty,display_title,pdfurl,url")
        rows = [dict(v, id=k.lstrip("D")) for k, v in page["documents"].items() if k != "facets"]
        found, offset = found + rows, offset + 100
        if not rows or offset >= int(page["total"]):
            return found


def fetch(doc: dict, cache: Path) -> Path:
    path = cache / f"{doc['id']}.pdf"
    if not path.exists():
        part = path.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", "--max-time", "60", "-A", CLIENT, "-o", str(part),
                        doc["pdfurl"].replace("http://", "https://")], check=True)
        part.rename(path)
    return path


# --- procurement plans

def read_plan(path: Path, doc: dict, pid: str, vocabulary: set[str]) -> list[dict]:
    import pdfplumber
    rows, section, columns = [], None, {}
    with pdfplumber.open(path) as pdf:
        for page_no, page in enumerate(pdf.pages, 1):
            for table in page.extract_tables():
                for cells in table:
                    first = words(cells[0])
                    if first.upper() in SECTIONS and not any(cells[1:]):
                        section, columns = SECTIONS[first.upper()], {}
                        continue
                    if letters(first).startswith("activityreference"):
                        columns = {}
                        for i, cell in enumerate(cells):
                            name = letters(cell)
                            step = next((m for start, m in MILESTONES if name.startswith(start)), None)
                            if step:
                                columns[i] = ("planned", step)
                                if i + 1 < len(cells) and not cells[i + 1]:
                                    columns[i + 1] = ("actual", step)
                            else:
                                field = next((f for start, f in FIELDS.items() if name.startswith(start)), None)
                                if field:
                                    columns[i] = ("field", field)
                        continue
                    if not section or not columns or not re.match(r"[A-Z]{2}[-/]", joined(first)):
                        continue
                    row = {}
                    steps: dict[str, dict] = {}
                    for i, (kind, name) in columns.items():
                        cell = cells[i] if i < len(cells) else None
                        if kind == "field":
                            row[name] = cell
                        elif iso(cell):
                            steps.setdefault(name, {})[f"{kind}_on"] = iso(cell)
                    raw = row.pop("reference")
                    reference, _, description = raw.partition(" /") if " /" in raw else raw.replace("\n/", " /").partition(" /")
                    order = [m for _, m in MILESTONES]
                    rows.append({
                        "kind": "plan_activity", "project_id": pid, "doc_id": doc["id"], "plan_date": doc["docdt"][:10],
                        "activity_ref": joined(reference).upper(), "description": mended(description, vocabulary),
                        "category": section, "component": mended(row.get("component"), vocabulary), "review_type": words(row.get("review_type")),
                        "method": known(row.get("method"), METHODS), "market_approach": known(row.get("market_approach"), MARKETS),
                        "estimated_usd": number(row.get("estimated_usd")), "actual_usd": number(row.get("actual_usd")),
                        "status": known(row.get("status"), STATUSES), "pdf_page": page_no,
                        "milestones": [{"milestone": m, "sequence": order.index(m) + 1, **steps[m]}
                                       for m in sorted(steps, key=order.index)]})
    for row in rows:
        if row["method"] == "Individual Consultant Selection":
            row["description"] = None      # may name the person
    return rows


# --- progress reports

def closing_dates(text: str) -> tuple[str, str] | None:
    """(original, revised) closing date of the Bank loan or credit that closes last. Trust funds are left out."""
    day = r"(\d{2}-\w{3}-\d{4})"
    found = re.findall(rf"\b(?:IBRD|IDA)-?\w+ [A-Z][A-Za-z ]*?(?: \d{{2}}-\w{{3}}-\d{{4}}){{3}} {day} {day}", text)
    dates = [(iso(original), iso(revised)) for original, revised in found]
    return max((d for d in dates if all(d)), key=lambda d: d[1], default=None)


def read_report(path: Path, doc: dict, pid: str) -> list[dict]:
    import pdfplumber
    out, order, component, level = [], 0, None, None
    base = {"project_id": pid, "doc_id": doc["id"], "reported_on": doc["docdt"][:10]}
    with pdfplumber.open(path) as pdf:
        texts = [p.extract_text() or "" for p in pdf.pages]
        whole = "\n".join(texts)
        plain = re.sub(r"[^\x20-\x7e\n]", "", whole)
        seq = re.search(r"Seq(?:uence)? No ?: ?(\d+)", whole)
        base["report_no"] = int(seq.group(1)) if seq else None
        for label, code in (("Progress towards achievement of PDO", "development_objective"),
                            ("Overall Implementation Progress (IP)", "implementation_progress"),
                            ("Overall Risk Rating", "overall_risk")):
            hit = re.search(re.escape(label) + rf"\s+(?:{RATINGS}|--)\s+({RATINGS})", plain)
            if hit:
                out.append({"kind": "project_rating", **base, "rating": code, "value": hit.group(1)})

        def add(name, baseline, baseline_on, actual, actual_on, target, target_on, page):
            nonlocal order
            order += 1
            unit = re.search(r"\(([^()]*(?:\([^()]*\))?[^()]*)\)\s*$", name)
            out.append({"kind": "result_indicator", **base, "indicator_no": order, "level": level or "outcome",
                        "component": component, "name": name[:unit.start()].strip().rstrip(".") if unit else name,
                        "unit": unit.group(1).split(",")[0] if unit else None, "baseline": number(baseline),
                        "baseline_on": iso(baseline_on), "actual": number(actual), "actual_on": iso(actual_on),
                        "target": number(target), "target_on": iso(target_on), "comment": None, "pdf_page": page})

        waiting = None      # older layout: the name comes first, then a Value line and a Date line
        for page_no, page in enumerate(pdf.pages, 1):
            for table in page.extract_tables():
                for cells in table:
                    first = words(cells[0])
                    if len(cells) == 9:
                        level = level or "outcome"
                        if first and not any(cells[1:]):
                            if first.startswith("Component"):
                                component, level = first, "intermediate"
                        elif words(cells[1]).startswith("Comments on"):
                            if out and out[-1]["kind"] == "result_indicator":
                                out[-1]["comment"] = words(cells[3])
                        elif first and number(cells[5]) is not None and number(cells[7]) is not None:
                            add(first, cells[1], cells[2], cells[5], cells[6], cells[7], cells[8], page_no)
                    elif len(cells) == 1:
                        for line in (cells[0] or "").split("\n"):
                            line = words(line)
                            if line.startswith("Component"):
                                component, level = line, "intermediate"
                            if line.startswith("►"):
                                waiting = {"name": line[1:].strip()}
                            elif waiting and "values" not in waiting and line.startswith("Value "):
                                waiting["values"] = line.split()[1:]
                            elif waiting and "values" in waiting and line.startswith("Date "):
                                v, d = waiting["values"], line.split()[1:]
                                if len(v) == 4 and len(d) == 4 and number(v[2]) is not None:
                                    add(waiting["name"], v[0], d[0], v[2], d[2], v[3], d[3], page_no)
                                waiting = None
                            elif waiting and "values" not in waiting and not re.match(r"Baseline|IN\d", line):
                                waiting["name"] += " " + line
        for hit in re.finditer(r"(Restructuring Level \d) Approved on (\d{2}-\w{3}-\d{4})", whole):
            out.append({"kind": "project_change", **base, "change_type": "restructuring", "changed_on": iso(hit.group(2)),
                        "description": hit.group(1)})
        if closing := closing_dates(whole):
            out.append({"kind": "closing_date", **base, "original_on": closing[0], "revised_on": closing[1]})
    return out


def read_disbursement_plan(path: Path, doc: dict, pid: str) -> list[dict]:
    """Expected disbursements by World Bank fiscal year (July to June), as approved, as revised and as paid."""
    import pdfplumber
    with pdfplumber.open(path) as pdf:
        text = "\n".join(p.extract_text() or "" for p in pdf.pages)
    if "Expected Disbursements" not in text:
        return []
    text = text.split("Expected Disbursements", 1)[1]
    return [{"kind": "disbursement_plan", "project_id": pid, "doc_id": doc["id"], "reported_on": doc["docdt"][:10],
             "fiscal_year": int(y), "original_usd": number(a), "revised_usd": number(b), "actual_usd": number(c)}
            for y, a, b, c in re.findall(r"^FY(\d{4}) ([\d,.]+) ([\d,.]+) ([\d,.]+)$", text, re.M)]


# --- facts a person read in a document: kept only when the exact words are found in it

def read_site_facts(docs: dict[str, dict], cache: Path, pid: str) -> list[dict]:
    import pdfplumber
    out, texts = [], {}
    for n, fact in enumerate(json.loads(SITE_FACTS.read_text()).get(pid, []), 1):
        doc = docs[fact["doc_id"]]
        if doc["id"] not in texts:
            with pdfplumber.open(fetch(doc, cache)) as pdf:
                texts[doc["id"]] = [letters_digits(p.extract_text() or "") for p in pdf.pages]
        page = next((i for i, t in enumerate(texts[doc["id"]], 1) if letters_digits(fact["quote"]) in t), None)
        if page is None:
            raise ValueError(f"not found word for word in {doc['id']}: {fact['quote']}")
        out.append({"kind": "site_progress", "project_id": pid, "fact_no": n, "reported_on": doc["docdt"][:10],
                    "pdf_page": page, **fact})
    return out


def letters_digits(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def loan_history(pid: str) -> list[dict]:
    """Every month end of the project's loans (IBRD) and credits (IDA), with the field names each dataset uses."""
    rows = []
    for dataset, resource, number in LOAN_HISTORY:
        skip = 0
        while True:
            data = get("https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice"
                       f"?datasetId={dataset}&resourceId={resource}&type=json&top=1000&skip={skip}"
                       f"&filter=project_id%3D'{quote(pid)}'").get("data", [])
            rows += [{"source": f"finances_one.{dataset}", "source_ref": f"{r[number]}:{r['end_of_period']}",
                      "body": {k: r[k] for k in LOAN_FIELDS if k in r}} for r in data]
            skip += len(data)
            if len(data) < 1000:
                break
    return rows


def read_project(pid: str, cache: Path, notices: Path) -> list[dict]:
    docs = list_documents(pid)
    rows = [{"kind": "document", "project_id": pid, "doc_id": d["id"], "doc_type": d.get("docty"),
             "title": words(d.get("display_title")), "published_on": (d.get("docdt") or "")[:10] or None,
             "url": (d.get("pdfurl") or d.get("url") or "").replace("http://", "https://") or None} for d in docs]
    readable = [d for d in docs if d.get("pdfurl") and d.get("docdt")]
    reports = [d for d in readable if d.get("docty") == REPORT]
    papers = sorted((d for d in readable if d.get("docty") == PAPER), key=lambda d: d["docdt"], reverse=True)
    plans = sorted((d for d in readable if d.get("docty") == PLAN and d["docdt"] >= "2023-07"), key=lambda d: d["docdt"], reverse=True)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda d: fetch(d, cache), reports + papers + plans))

    vocabulary = word_list([cache / f"{d['id']}.pdf" for d in reports[:3] + papers[:3]], notices)
    with ProcessPoolExecutor(4) as pool:
        read_plans = pool.map(read_plan, [cache / f"{d['id']}.pdf" for d in plans], plans, [pid] * len(plans), [vocabulary] * len(plans))
        read_reports = pool.map(read_report, [cache / f"{d['id']}.pdf" for d in reports], reports, [pid] * len(reports))
        for found in (*read_plans, *read_reports):      # every plan is kept: silver finds the newest line of each activity
            rows += found
    for doc in papers:                  # the newest paper that has the table
        if table := read_disbursement_plan(cache / f"{doc['id']}.pdf", doc, pid):
            rows += table
            break
    return rows + read_site_facts({d["id"]: d for d in docs}, cache, pid)


def save(path: Path, project_ids: list[str], rows: list[dict]) -> None:
    """Write the rows, keeping what the file already holds about other projects."""
    lines = path.read_text().splitlines() if path.exists() else []
    kept = [line for line in lines if line.strip() and json.loads(line)["body"].get("project_id") not in project_ids]
    write(path, rows)
    path.write_text("".join(line + "\n" for line in kept) + path.read_text())


def main(out: Path, project_ids: list[str], cache: Path) -> None:
    cache.mkdir(parents=True, exist_ok=True)
    facts, history = [], []
    for pid in project_ids:
        rows, seen, kinds = read_project(pid, cache, out / "notices.jsonl"), {}, {}
        for row in rows:                # a document can belong to several projects, so the project is part of the reference
            ref = f"{pid}:{row['doc_id']}:{row['kind']}"
            seen[ref] = seen.get(ref, 0) + 1
            kinds[row["kind"]] = kinds.get(row["kind"], 0) + 1
            facts.append({"source": "wds", "source_ref": f"{ref}:{seen[ref]}", "body": row})
        months = loan_history(pid)
        history += months
        print(pid, kinds, len(months), "loan months")
    save(out / "document_facts.jsonl", project_ids, facts)
    save(out / "loan_history.jsonl", project_ids, history)
    write(out / "agency_areas.jsonl", [{"source": "reference", "source_ref": f"{a['country_code']}:{a['agency']}", "body": a}
                                       for a in json.loads(AGENCY_AREAS.read_text())])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("projects", nargs="+")
    parser.add_argument("--cache", type=Path, required=True, help="folder for the downloaded PDFs, outside the repository")
    a = parser.parse_args()
    main(a.out, a.projects, a.cache)
