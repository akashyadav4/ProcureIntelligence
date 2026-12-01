"""What the plan says about the package, copied out by the model with the words each value came from. A value whose quote is not found
in the plan is dropped (the model may not invent), and what the plan does not say is listed as missing."""
from __future__ import annotations

from typing import Callable

from procintel.core import llm, prompts
from procintel.plancheck import text as T

FIELDS = ("description", "reference", "category", "method", "marketApproach", "reviewType", "estimatedAmount", "currency", "financing",
          "component", "executingAgency", "justificationOfMethod", "planPeriod", "approvalDate", "revisionDate",
          "noticeDate", "biddingDocumentsDate", "bidOpeningDate", "evaluationReportDate", "contractSignatureDate", "contractCompletionDate")
DATES = ("noticeDate", "biddingDocumentsDate", "bidOpeningDate", "evaluationReportDate", "contractSignatureDate", "contractCompletionDate")
REQUIRED = ("category", "method", "estimatedAmount", "reviewType")      # step 2 of the checklist; planned dates are required as a group
MAX_TOKENS = 4000


def _amount(v) -> float | None:
    try:
        return float(str(v).replace(",", "").replace(" ", ""))
    except ValueError:
        return None


def extract(excerpt: str, plan_norm: str, reference: str, description: str | None,
            complete: Callable[..., str] = llm.complete) -> dict:
    """{"fields": {name: {"value", "quote"}}, "missing": [...], "dropped": [...]}. ValueError when the model's answer cannot be read."""
    system = prompts.get("plan_extract", reference=reference, description=description or "(none given)")
    raw = T.json_object(complete(system, excerpt, temperature=0, max_tokens=MAX_TOKENS))
    given = raw.get("fields") if isinstance(raw.get("fields"), dict) else raw
    fields, dropped = {}, []
    for name in FIELDS:
        item = given.get(name) if isinstance(given.get(name), dict) else {}
        value, quote = item.get("value"), str(item.get("quote") or "")
        if value in ("", None) or (isinstance(value, str) and not value.strip()):
            value = None
        if value is not None and not T.contains(plan_norm, quote):
            dropped.append(name)                       # said without words from the plan to back it: not accepted
            value = None
        if name == "estimatedAmount" and value is not None and (value := _amount(value)) is None:
            dropped.append(name)
        fields[name] = {"value": value, "quote": quote if value is not None else ""}
    missing = [n for n in REQUIRED if fields[n]["value"] is None]
    if not any(fields[d]["value"] for d in DATES):
        missing.append("plannedDates")
    return {"fields": fields, "missing": missing, "dropped": dropped}
