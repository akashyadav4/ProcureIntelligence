"""Step 8, learn from the outcome: planned against actual dates per milestone, the interventions taken and what came of them, stored as a labelled case
that the evidence of a similar package shows (step 1) and its brief can tell (step 7).
Also the useful / not useful ratings of findings and briefs (C10)."""
from __future__ import annotations

import json
import uuid
from datetime import date, datetime, timezone
from typing import Callable, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from procintel.journey import award, brief, entries, plan_reading, plan_rules, ppsd, step_state, store
from procintel.journey.validators import Iso

store.register("""CREATE TABLE IF NOT EXISTS outcome (package_id VARCHAR, body VARCHAR, saved_by VARCHAR, saved_at TIMESTAMP)""")
store.register("""CREATE TABLE IF NOT EXISTS finding_feedback (id VARCHAR, target_kind VARCHAR, target_id VARCHAR, rating VARCHAR, comment VARCHAR,
               created_by VARCHAR, created_at TIMESTAMP)""")



class Milestone(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1)
    planned: Iso | None = None
    actual: Iso | None = None


class Intervention(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: Iso
    what: str = Field(min_length=1)
    result: str = Field(min_length=1)


class OutcomeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    milestones: list[Milestone] = []
    interventions: list[Intervention] = []


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _with_variance(body: dict) -> dict:
    for m in body.get("milestones", []):
        m["varianceDays"] = (date.fromisoformat(m["actual"]) - date.fromisoformat(m["planned"])).days if m.get("planned") and m.get("actual") else None
    return body


NOTICE, AWARD, SIGNING, COMPLETION = "Tender notice", "Contract award", "Contract signing", "Completion"


def _said(e: ValidationError) -> str:
    where, what = e.errors()[0]["loc"], {"interventions": "Intervention", "milestones": "Milestone"}
    if len(where) == 3 and where[0] in what:
        return f"{what[where[0]]} {where[1] + 1}: {where[2]} is missing{' or not a date' if where[2] in ('date', 'planned', 'actual') else ''}."
    return "The outcome could not be read."


def _possible(milestones: list[dict], today: date) -> None:
    """Refuses actual dates that cannot have happened: one in the future, anything before the tender notice, a completion before the award or signing.
    Award and signing are not held to each other: the records date them either way round."""
    happened = {m["name"]: date.fromisoformat(m["actual"]) for m in milestones if m.get("actual")}
    wrong = [f"{name} ({d.isoformat()}) is in the future" for name, d in happened.items() if d > today]
    wrong += [f"{name} ({d.isoformat()}) is before {first} ({happened[first].isoformat()})" for first in (NOTICE, AWARD, SIGNING) if first in happened
              for name, d in happened.items() if d < happened[first] and (first == NOTICE or name == COMPLETION)]
    if wrong:
        raise ValueError(f"Check the actual dates: {'; '.join(wrong)}. Correct them, or leave a date you are not sure of empty.")


def _span(milestones: list[dict], which: str) -> int | None:
    """Days from the tender notice to the contract award, planned or actual; None unless both dates are there."""
    at = {m["name"].strip().lower(): m.get(which) for m in milestones}
    a, b = at.get(NOTICE.lower()), at.get(AWARD.lower())
    return (date.fromisoformat(b) - date.fromisoformat(a)).days if a and b else None


def _against(days: int, other: int, what: str) -> str:
    return f"{abs(days - other)} {'more' if days > other else 'fewer'} than {what}"


def _timing(milestones: list[dict], bench: dict | None) -> dict | None:
    """How long tender notice to award took against the plan and the benchmark; None without both actual dates."""
    days, planned = _span(milestones, "actual"), _span(milestones, "planned")
    if days is None:
        return None
    if days < 0:
        return {"actualDays": None, "plannedDays": planned, "text": "The contract award date is before the tender notice date, so the time taken cannot be compared."}
    parts = [] if planned is None else ["as planned" if days == planned else _against(days, planned, f"the {planned} planned")]
    tail = " No benchmark was available."
    if bench:
        mid = f"the median of {bench['medianDays']} days for {bench['n']} comparable packages ({bench['scope']})"
        parts.append(f"the same as {mid}" if days == bench["medianDays"] else _against(days, bench["medianDays"], mid))
        p90 = bench.get("p90Days")
        tail = "" if p90 is None else f" That is longer than 9 in 10 of them ({p90} days)." if days > p90 else f" 9 in 10 of them finished within {p90} days."
    return {"actualDays": days, "plannedDays": planned, "text": f"From tender notice to contract award took {days} days" + (": " + ", and ".join(parts) if parts else "") + "." + tail}


def labels(package_id: str, package: dict | None) -> dict:
    """What the case is filed under, so a similar package finds it: its PPSD contract, plan row and signed brief, and what, how and where it bought."""
    project, row = step_state.project_of(package_id), package_id.split("/", 1)[-1]
    linked = (plan_rules.get_links(package_id).get(row) or {}).get("ppsdContractId")
    contract = next((c for c in (ppsd.current(project) or {}).get("contracts", []) if c["id"] == linked), {})
    p, country = package or {}, (package or {}).get("country") or {}
    return {"projectId": project, "planRowId": row, "ppsdContractId": linked, "ppsdContract": contract.get("title"), "briefVersion": brief.signed_version(package_id),
            "procGroup": p.get("procGroup"), "methodCode": p.get("methodCode"), "description": p.get("description"), "countryCode": country.get("code"), "country": country.get("name")}


def cases(package_id: str, like: dict, visible: Callable[[list[str]], set[str]], limit: int = 5) -> list[dict]:
    """The recorded outcomes of other packages that bought the same kind of thing, most alike first, each with why it is alike. `visible` gives the packages the
    caller may see. An outcome with no time taken, no difference from its plan and no intervention teaches nothing and is left out."""
    con = store.connect()
    try:
        rows = con.execute("SELECT package_id, body, saved_at FROM outcome WHERE package_id <> ? ORDER BY saved_at DESC", [package_id]).fetchall()
    finally:
        con.close()
    out = []
    for pid, body, at in rows:
        rec = json.loads(body)
        own = rec.get("labels") or {}
        if not own.get("procGroup") or own["procGroup"] != like.get("procGroup"):
            continue
        if not (rec.get("timing") or rec["interventions"] or any(m.get("varianceDays") is not None for m in rec["milestones"])):
            continue
        why = ["same kind of purchase"] + [text for key, text in (("methodCode", "same method"), ("countryCode", "same country"), ("projectId", "same project")) if own.get(key) and own[key] == like.get(key)]
        out.append({"packageId": pid, "description": own.get("description"), "country": own.get("country"), "reasons": why, "timing": rec.get("timing"), "milestones": rec["milestones"],
                    "interventions": rec["interventions"], "savedAt": at.isoformat(timespec="seconds") + "Z"})
    seen = visible([c["packageId"] for c in out]) if out else set()
    return sorted((c for c in out if c["packageId"] in seen), key=lambda c: -len(c["reasons"]))[:limit]


def suggest(package_id: str, package: dict | None, plan_fn: Callable[[str], dict] | None = None) -> dict:
    """Dates to start the outcome from, each with where it was read: what the specialist confirmed in steps 3 and 6 first, then the Bank's records and the published
    plan. Where two sources give different actual dates, `notes` says so. Nothing is saved."""
    notes: list[str] = []
    try:
        plan = (plan_fn or plan_reading.read)(package_id)
        plan_source = f"the published plan dated {plan['plan']['date'][:10]}" if plan["plan"].get("date") else "the published plan"
    except Exception:   # no readable plan, or the package is not in it
        plan, plan_source = {"planRow": {}}, ""
        notes.append("The package's row in the published plan could not be read, so its dates are not used.")
    checked = (entries.get(package_id, plan_rules.STEP) or {}).get("plannedDates") or {}
    published, happened = plan["planRow"].get("plannedDates") or {}, plan.get("actualDates") or {}
    entered, p = (award.get(package_id) or {}).get("record") or {}, package or {}
    names = {NOTICE: "notice", "Evaluation report": "evaluationReport", AWARD: "award", SIGNING: "contractSigning", COMPLETION: "completion"}
    records = {NOTICE: [(p.get("tenderStart"), "the World Bank procurement notices", "say")],
               AWARD: [(entered.get("contractAwardDate"), "the award you entered in step 6", "says"), (p.get("awardDate"), "the World Bank award records", "say")]}
    out = []
    for name, key in names.items():
        m = {"name": name}
        planned = [(checked.get(key), "the plan row you checked in step 3"), (published.get(key) or (plan.get("plannedCompletion") if key == "completion" else None), plan_source)]
        if (first := next((x for x in planned if x[0]), None)):
            m |= {"planned": first[0], "plannedSource": first[1]}
        actual = [x for x in [*records.get(name, []), (happened.get(key), plan_source, "says")] if x[0]]
        if actual:
            # a tender notice that was amended or issued again must not move the date the tender was first announced
            chosen = min(actual, key=lambda x: x[0]) if name == NOTICE else actual[0]
            why = " The earlier date is used, as a later notice may be the same one issued again." if name == NOTICE else ""
            m |= {"actual": chosen[0], "actualSource": chosen[1]}
            notes += [f"{name}: {chosen[1]} {chosen[2]} {chosen[0]}; {src} {verb} {d}.{why}" for d, src, verb in actual if d != chosen[0]]
        if key != "evaluationReport" or len(m) > 1:
            out.append(m)
    happened_on = [(m["name"], m["actual"]) for m in out if m.get("actual")]
    for (a, first), (b, then) in zip(happened_on, happened_on[1:]):
        if then < first:
            notes.append(f"The actual dates are not in order: {b.lower()} ({then}) is before {a.lower()} ({first}). Check which is right.")
    return {"milestones": out, "notes": notes}


def save(package_id: str, body: dict, user: str | None, benchmark: dict | None = None, labels: dict | None = None) -> dict:
    """ValueError, in words for the specialist, for a field that is missing or unreadable and for actual dates that cannot have happened."""
    try:
        clean = OutcomeBody.model_validate(body).model_dump(exclude_none=True)
    except ValidationError as e:
        raise ValueError(_said(e)) from e
    _possible(clean.get("milestones", []), date.today())
    clean = _with_variance({**clean, "milestones": clean.get("milestones", []), "interventions": clean.get("interventions", [])})
    clean |= {"benchmark": benchmark, "timing": _timing(clean["milestones"], benchmark), "labels": labels}
    con = store.connect()
    try:
        con.execute("DELETE FROM outcome WHERE package_id = ?", [package_id])
        con.execute("INSERT INTO outcome VALUES (?, ?, ?, ?)", [package_id, json.dumps(clean), user, _now()])
    finally:
        con.close()
    return {"packageId": package_id, **clean, "savedBy": user}


def get(package_id: str) -> dict | None:
    con = store.connect()
    try:
        row = con.execute("SELECT body, saved_by, saved_at FROM outcome WHERE package_id = ?", [package_id]).fetchone()
    finally:
        con.close()
    return {"packageId": package_id, **json.loads(row[0]), "savedBy": row[1], "savedAt": row[2].isoformat(timespec="seconds") + "Z"} if row else None


class Rating(BaseModel):
    model_config = ConfigDict(extra="forbid")
    targetKind: Literal["finding", "brief"]
    targetId: str = Field(min_length=1)
    rating: Literal["useful", "not_useful"]
    comment: str = ""


def rate(body: dict, user: str | None) -> dict:
    r = Rating.model_validate(body)
    con = store.connect()
    try:
        con.execute("INSERT INTO finding_feedback VALUES (?, ?, ?, ?, ?, ?, ?)", [uuid.uuid4().hex[:12], r.targetKind, r.targetId, r.rating, r.comment, user, _now()])
    finally:
        con.close()
    return r.model_dump()


def ratings(target_kind: str, target_id: str) -> list[dict]:
    con = store.connect()
    try:
        rows = con.execute("SELECT rating, comment, created_by FROM finding_feedback WHERE target_kind = ? AND target_id = ? ORDER BY created_at", [target_kind, target_id]).fetchall()
    finally:
        con.close()
    return [{"rating": r, "comment": c, "createdBy": u} for r, c, u in rows]
