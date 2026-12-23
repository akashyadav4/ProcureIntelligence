"""Step 7, the planning brief: assembled from the findings the specialist decided, each line with its source, then signed and locked.

A signature is a record that this person confirmed this content in PRISM at this time (with a hash of it). It is not an approval or a clearance.
A signed version never changes: a later draft is the next version. Signing is refused while a finding is undecided, the PPSD record is missing, a review
route could not be checked for lack of a risk rating, or the draft no longer matches the findings.
"""
from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from procintel.journey import applicability, findings, plan_rules, ppsd, rulepack, step_state, store

store.register("""CREATE TABLE IF NOT EXISTS brief (package_id VARCHAR, version INTEGER, status VARCHAR, body VARCHAR, signed_by VARCHAR, signed_at TIMESTAMP,
               content_hash VARCHAR, created_by VARCHAR, created_at TIMESTAMP)""")
store.register("ALTER TABLE brief ADD COLUMN IF NOT EXISTS signed_account VARCHAR")
store.register("ALTER TABLE brief ADD COLUMN IF NOT EXISTS signed_zone VARCHAR")

CONFIRMATION = "Record of confirmation, not an approval."
ROUTES = ("R-01", "R-02", "R-03")


class AlreadySigned(Exception):
    """The version is signed and locked."""


class Blocked(Exception):
    def __init__(self, blockers: list[str]):
        super().__init__("; ".join(blockers))
        self.blockers = blockers


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _all_findings(package_id: str) -> list[dict]:
    """The findings this package's brief rests on: the project-level ones, those of the PPSD contracts this package's plan row carries out, and its own."""
    mine = {link["ppsdContractId"] for link in plan_rules.get_links(package_id).values()}
    project = [f for f in findings.for_scope("project", step_state.project_of(package_id)) if f["subject"] == "project" or f["subject"] in mine]
    return project + findings.for_scope("package", package_id)


def blockers(package_id: str) -> list[str]:
    out = []
    record = ppsd.current(step_state.project_of(package_id))
    if record is None:
        out.append("There is no PPSD record for the project.")
    else:
        ran = findings.for_scope("project", step_state.project_of(package_id), 2)
        if not ran:
            out.append("The PPSD checks have not been run: run them in step 2.")
        else:
            old = sorted({f["values"].get("ppsdVersion") for f in ran if f["values"].get("ppsdVersion") != record["version"]}, key=lambda v: v or 0)
            if old:
                out.append(f"The PPSD checks ran on version {old[0]} and the PPSD is now version {record['version']}: run the checks again.")
    items = _all_findings(package_id)
    undecided = sum(1 for f in items if f["decision"] is None and f["result"] != "pass")
    if undecided:
        out.append(f"{undecided} finding{'s are' if undecided != 1 else ' is'} undecided: accept, edit or reject each one.")
    if any(f["ruleId"] in ROUTES and f["result"] == "not_checkable" and "risk rating" in f["message"] for f in items):
        out.append("A procurement risk rating is missing, so the review routes cannot be checked.")
    return out


def check_counts(package_id: str) -> list[dict]:
    """One sentence per step on what its checks found, from the findings as they stand now."""
    by_step: dict[int, list[dict]] = {}
    for f in _all_findings(package_id):
        by_step.setdefault(f["step"], []).append(f)
    out = []
    for step, items in sorted(by_step.items()):
        aside = sum(f["decision"] == "reject" for f in items)
        count = {r: sum(f["result"] == r and f["decision"] != "reject" for f in items) for r in findings.RESULTS}
        parts = [f"{count['pass']} passed"] if count["pass"] else []
        parts += [f"{count['flag']} need{'s' if count['flag'] == 1 else ''} a look"] if count["flag"] else []
        parts += [f"{count['not_checkable']} could not be made"] if count["not_checkable"] else []
        parts += [f"{aside} set aside by the specialist"] if aside else []
        said = ", ".join(parts[:-1]) + " and " + parts[-1] if len(parts) > 1 else parts[0]
        out.append({"text": f"Step {step}, {applicability.TITLES[step]}: {len(items)} check{'s' if len(items) != 1 else ''} ran; {said}.",
                    "source": {"recordId": f"findings:{package_id}:{step}", "label": f"Checks run in PRISM, step {step}"}})
    return out


def _lines(package_id: str) -> list[dict]:
    items = sorted((f for f in _all_findings(package_id) if f["decision"] in ("accept", "edit")), key=lambda f: (f["step"], f["ruleId"], f["subject"]))
    lines = [{"text": f["message"] + (f" Specialist's note: {f['reason']}" if f["decision"] == "edit" else ""), "source": f["source"], "ruleId": f["ruleId"],
              "result": f["result"], "decision": f["decision"], "step": f["step"]} for f in items]
    record = ppsd.current(step_state.project_of(package_id))
    if record:
        lines.append({"text": f"The PPSD record used is version {record['version']} (form: {record['form']}).", "source": {"recordId": f"ppsd:{record['projectId']}:{record['version']}", "label": f"PPSD record, version {record['version']}"},
                      "ruleId": None, "result": None, "decision": None, "step": 2})
    return lines


def _narrative(raw: list[dict] | None) -> list[dict]:
    """Only sentences that carry a source; the rest are dropped, never shown unsupported."""
    keep = []
    for s in raw or []:
        sources = [x for x in s.get("sources") or [s.get("source") or {}] if x.get("recordId") or (x.get("document") and x.get("paragraph"))]
        if s.get("text") and sources:
            keep.append({"text": s["text"], "sources": sources})
    return keep


def keep_sentences(package_id: str, keep: list[int]) -> tuple[list[dict], str | None]:
    """The sentences of the current draft's narrative with these numbers (from 0), and how it was made. AlreadySigned: the latest version is locked."""
    now = get(package_id) or {}
    if now.get("status") == "signed":
        raise AlreadySigned(f"version {now['version']} is signed and locked; make a new draft to change it")
    return [s for i, s in enumerate(now.get("narrative") or []) if i in keep], now.get("narrativeNote")


def _coverage(package_id: str) -> dict:
    pack = rulepack.get()
    record = ppsd.current(step_state.project_of(package_id))
    items = _all_findings(package_id)
    return {"ppsdVersion": record["version"] if record else None, "stepsWithFindings": sorted({f["step"] for f in items}),
            "notChecked": {str(n): pack.not_checked(n) for n in range(1, 9) if pack.not_checked(n)}}


def _iso(t: datetime | None) -> str | None:
    return t.isoformat(timespec="seconds") + "Z" if t else None


def _zone(name: str | None) -> str | None:
    """The time zone by its name, or None when it is not one."""
    try:
        return ZoneInfo(name).key if name else None
    except (ZoneInfoNotFoundError, ValueError):
        return None


def _signed_on(at: datetime, zone: str | None) -> str:
    """The date of signing where the specialist was; the time itself is the server's, kept as UTC."""
    local = at.replace(tzinfo=timezone.utc).astimezone(ZoneInfo(zone)) if zone else at
    return f"{local.date().isoformat()} ({zone or 'UTC'})"


def _basis(package_id: str) -> str:
    """A fingerprint of what the brief rests on: the PPSD version and every finding with its decision. Running the same checks again leaves it as it is."""
    record = ppsd.current(step_state.project_of(package_id))
    items = sorted(json.dumps([f["step"], f["ruleId"], f["subject"], f["result"], f["message"], f["decision"], f["reason"]]) for f in _all_findings(package_id))
    return hashlib.sha256(json.dumps([record["version"] if record else None, items]).encode()).hexdigest()


def _changed(package_id: str, body: dict) -> str | None:
    """Words for the specialist when the records moved on after signing; a brief signed before the fingerprint was kept is compared by its lines."""
    same = body["basis"] == _basis(package_id) if body.get("basis") else body["lines"] == _lines(package_id)
    return None if same else "The records have changed since this version was signed. Make a new version to include what has changed."


def _public(row: tuple) -> dict:
    package_id, version, status, body, by, at, digest, created_by, created_at, account, zone = row
    rec = {"packageId": package_id, "version": version, "status": status, **json.loads(body), "createdBy": created_by, "createdAt": _iso(created_at),
           "signedBy": by, "signedAccount": account, "signedAt": _iso(at), "contentHash": digest}
    if status == "signed":
        rec["signatureLabel"] = f"Signed by {by} on {_signed_on(at, zone)}. {CONFIRMATION}"
    rec["blockers"] = blockers(package_id) if status == "draft" else []
    rec["changedSince"] = _changed(package_id, rec) if status == "signed" else None
    return rec


_COLS = "package_id, version, status, body, signed_by, signed_at, content_hash, created_by, created_at, signed_account, signed_zone"


def _row(con, package_id: str, version: int | None):
    if version is None:
        return con.execute(f"SELECT {_COLS} FROM brief WHERE package_id = ? ORDER BY version DESC LIMIT 1", [package_id]).fetchone()
    return con.execute(f"SELECT {_COLS} FROM brief WHERE package_id = ? AND version = ?", [package_id, version]).fetchone()


def get(package_id: str, version: int | None = None) -> dict | None:
    con = store.connect()
    try:
        row = _row(con, package_id, version)
    finally:
        con.close()
    return _public(row) if row else None


def signed_version(package_id: str) -> int | None:
    """The latest signed version of the package's brief."""
    con = store.connect()
    try:
        return con.execute("SELECT max(version) FROM brief WHERE package_id = ? AND status = 'signed'", [package_id]).fetchone()[0]
    finally:
        con.close()


def _update_draft(con, package_id: str, version: int, body_json: str, user: str | None) -> bool:
    """Replace the content of a draft. Never touches a signed version: the update only matches a row that is still a draft."""
    return bool(con.execute("UPDATE brief SET body = ?, created_by = ?, created_at = ? WHERE package_id = ? AND version = ? AND status = 'draft'",
                            [body_json, user, _now(), package_id, version]).fetchone()[0])


def _lock(con, package_id: str, version: int, account: str | None, name: str, digest: str, zone: str | None = None) -> bool:
    """Sign a draft. Matches only a row that is still a draft, so a second signature can never replace the first."""
    return bool(con.execute("UPDATE brief SET status = 'signed', signed_by = ?, signed_account = ?, signed_at = ?, content_hash = ?, signed_zone = ? "
                            "WHERE package_id = ? AND version = ? AND status = 'draft'", [name, account, _now(), digest, zone, package_id, version]).fetchone()[0])


def draft(package_id: str, user: str | None, narrative: list[dict] | None = None, note: str | None = None) -> dict:
    """A draft of the brief from the findings as they stand now. A signed latest version is never touched: the draft is the next version."""
    told = _narrative(narrative)
    body = {"basis": _basis(package_id), "lines": _lines(package_id), "narrative": told, "narrativeNote": note if told else None, "narrativeChecks": [c["text"] for c in check_counts(package_id)] if told else [],
            "dataCutOff": {"date": date.today().isoformat(), "rulePackVersion": rulepack.get().version}, "sourceCoverage": _coverage(package_id)}
    con = store.connect()
    try:
        latest = _row(con, package_id, None)
        version = latest[1] if latest else 0
        if not (latest and latest[2] == "draft" and _update_draft(con, package_id, version, json.dumps(body), user)):
            version += 1   # nothing to replace, or the draft was signed in the meantime: the draft is the next version
            con.execute("INSERT INTO brief (package_id, version, status, body, created_by, created_at) VALUES (?, ?, 'draft', ?, ?, ?)",
                        [package_id, version, json.dumps(body), user, _now()])
        row = _row(con, package_id, version)
    finally:
        con.close()
    return _public(row)


def _hash(package_id: str, version: int, body: dict) -> str:
    return hashlib.sha256(json.dumps({"packageId": package_id, "version": version, **body}, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def sign(package_id: str, version: int, user: str | None, name: str | None = None, time_zone: str | None = None) -> dict:
    """Sign and lock a draft in the specialist's name (`user` is the account that made the call). LookupError: no such version. AlreadySigned: it is locked.
    Blocked: what stands in the way. ValueError: no name."""
    name = (name or user or "").strip()
    if not name:
        raise ValueError("the specialist's name is needed to sign")
    con = store.connect()
    try:
        row = _row(con, package_id, version)
        if row is None:
            raise LookupError(f"{package_id} v{version}")
        if row[2] == "signed":
            raise AlreadySigned(f"version {version} is signed and locked; make a new draft to change it")
        body = json.loads(row[3])
        problems = blockers(package_id)
        if body["lines"] != _lines(package_id):
            problems.append("The draft is out of date: the findings changed since it was made. Make a new draft.")
        elif body["narrative"] and body.get("narrativeChecks") != [c["text"] for c in check_counts(package_id)]:
            problems.append("The narrative is out of date: the checks changed since it was written. Make a new draft.")
        if problems:
            raise Blocked(problems)
        if not _lock(con, package_id, version, user, name, _hash(package_id, version, body), _zone(time_zone)):
            raise AlreadySigned(f"version {version} was signed while you were signing it")
        out = _row(con, package_id, version)
    finally:
        con.close()
    return _public(out)
