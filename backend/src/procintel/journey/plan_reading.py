"""Step 3 from the source: the package's row in the project's latest published procurement plan, as the plan row the checks take.

The columns are read by position (procintel.packages.plan_table) and no model is called. Every value comes with the column and the words it was read from. A blank,
a word that is not known or a column the plan lacks leaves the value out and says so in `missing`; nothing is guessed. The specialist confirms the row before
the checks run. The period the plan covers is never filled in: plans state it in free text that is often left over from the original plan.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Callable

from procintel.journey import methods
from procintel.packages import plan_table
from procintel.packages.plan_source import Plan, PlanUnavailable, latest_plan
from procintel.plancheck import locate

REVIEW = {"prior": "prior", "previa": "prior", "post": "post", "posterior": "post", "apriori": "prior", "aposteriori": "post"}
# milestones of the plan's table that step 3 asks for
DATES = {"notice": ("notice", "Tender notice"), "opening": ("bidOpening", "Bid opening"), "evaluation": ("evaluationReport", "Evaluation report"), "signing": ("contractSigning", "Contract signing")}


class Ambiguous(Exception):
    """The plan holds more than one row with the package's reference."""


def _plain(text: str) -> str:
    return "".join(re.findall(r"[a-z]+", unicodedata.normalize("NFKD", text.lower())))


def _review(text: str) -> str | None:
    return REVIEW.get(_plain(text))


def _competition(text: str) -> str | None:
    """Open competition is told apart by its reach; limited and direct are what they are, national or not."""
    t = _plain(text)
    if t.startswith("limited"):
        return "limited"
    if t.startswith("direct"):
        return "direct"
    return {"openinternational": "international", "opennational": "national", "open": "open"}.get(t)


def _method(text: str) -> str | None:
    code = methods.code(text)
    return code if code in methods.known() else None


def _cancelled(row: dict) -> bool:
    return _plain(row["cells"].get("ProcessStatus", "")).startswith(("cancel", "annul"))


def _amount(text: str) -> float | None:
    m = re.fullmatch(r"\d{1,3}(?:,?\d{3})*(?:\.\d+)?", text.replace(" ", ""))
    value = float(m[0].replace(",", "")) if m else 0.0
    return value or None   # STEP writes 0.00 when no amount was entered


COLUMNS = (("reviewType", "ReviewType", "Review Type", "review type", _review), ("method", "Method", "Method", "method", _method),
           ("competition", "MarketApproach", "Market Approach", "market approach", _competition),
           ("estimatedCostUsd", "EstimatedAmount(US$)", "Estimated Amount (US$)", "estimated cost", _amount))


def _version(plan: Plan) -> str | None:
    """"update" when the plan states an original approval date and a later revision date; None when it does not say."""
    label = re.search(r"Approval Date of the Original Procurement Plan", plan.text)
    end = re.search(r"Revised Plan Date", plan.text[label.end():]) if label else None
    if not end:
        return None
    dates = re.findall(r"\d{4}-\d{2}-\d{2}", plan.text[max(0, label.start() - 100):label.end() + end.start()])
    return "update" if len(dates) >= 2 and dates[-1] > dates[-2] else None


def _mentions(text: str, ref: str) -> bool:
    """Whether the plan's text holds this reference on its own, even when it is wrapped over lines (and not as the start of a longer one)."""
    letters = r"\s*".join(re.escape(ch) for ch in re.sub(r"\s+", "", ref))
    return bool(re.search(r"(?<![\w./-])" + letters + r"(?![\w./-]|\.\d)", text, re.IGNORECASE))


def read(package_id: str, plan_fn: Callable[[str], Plan] | None = None, table_fn: Callable[[str, str], list[dict] | None] | None = None) -> dict:
    """The plan row with where each value came from. PlanUnavailable: no readable plan. LookupError: the package is not in it. Ambiguous: it is there more than once."""
    plan = (plan_fn or latest_plan)(package_id.split("/", 1)[0])
    rows = (table_fn or plan_table.table)(plan.doc_id, plan.url)
    if not rows:
        raise PlanUnavailable("the table of the latest published procurement plan could not be read")
    ref = locate.activity_ref(package_id)
    found = plan_table.find(rows, ref)
    if not found and _mentions(plan.text, ref):
        raise PlanUnavailable("the latest published procurement plan mentions this package, but its row could not be read")
    if not found:
        raise LookupError(ref)
    dropped = 0
    if any(r != found[0] for r in found[1:]):   # a cancelled attempt often stays in the plan beside the one that replaced it
        live = [r for r in found if not _cancelled(r)]
        if len(live) != 1:
            raise Ambiguous(f"the plan has {len(found)} different rows with the reference {ref}")
        dropped, found = len(found) - 1, live
    row, cells = found[0], found[0]["cells"]

    out: dict = {"id": ref, "title": row["description"]}
    words = [{"field": "title", "column": "Activity Reference No. / Description", "text": row["description"]}]
    missing: list[str] = [f"The plan also holds {dropped} cancelled row{'s' if dropped != 1 else ''} with this reference; the live one is used."] if dropped else []
    for field, key, column, name, parse in COLUMNS:
        text = cells.get(key, "")
        value = parse(text) if text else None
        if value is None:
            missing.append(f"The {name} reads '{text}', which PRISM does not know." if text and field != "estimatedCostUsd" else f"The plan gives no {name} for this package.")
            continue
        out[field] = value
        words.append({"field": field, "column": column, "text": text})
    planned = {}
    for key, (field, name) in DATES.items():
        d = (row["milestones"].get(key) or {}).get("planned")
        if d:
            planned[field] = d.isoformat()
            words.append({"field": field, "column": plan_table.LABELS[key] + ", planned", "text": d.isoformat()})
        else:
            missing.append(f"The plan gives no planned date for: {name.lower()}.")
    missing.append("Published plans have no planned award date; the evaluation report and recommendation for award is the nearest date.")
    missing.append("The period the plan covers is not filled in: plans state it in free text that is often out of date.")
    out["plannedDates"] = planned
    signed_or_done = {"completion": ("completion", "Contract completion"), **DATES}
    actual = {field: d.isoformat() for key, (field, _) in signed_or_done.items() if (d := (row["milestones"].get(key) or {}).get("actual"))}
    completion = (row["milestones"].get("completion") or {}).get("planned")
    if plan.date:
        out["planDate"] = plan.date[:10]
    if (version := _version(plan)):
        out["planVersion"] = version
    out["sourceText"] = " | ".join(f"{w['column']}: {w['text']}" for w in words if w["field"] != "title")

    process, status = _plain(cells.get("ProcurementProcess", "")), cells.get("ProcessStatus", "")
    return {"packageId": package_id, "planRow": out, "words": words, "missing": missing, "actualDates": actual,
            "plannedCompletion": completion.isoformat() if completion else None, "status": status or None, "cancelled": _cancelled(row),
            "envelopes": "two" if process.endswith("twoenvelope") else "single" if process.endswith("oneenvelope") else None,
            "plan": {"docId": plan.doc_id, "title": plan.title, "date": plan.date, "url": plan.url}}
