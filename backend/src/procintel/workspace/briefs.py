"""A brief of a plan, its reviews and its signature. The brief is written from the plan when it is read; signing keeps a
copy that never changes again, until a new version is started.

A review can only be answered by the named account, signed in as itself. The shared token and sign-in switched off name
one user for everybody, so there a review cannot be answered and a brief cannot be signed."""
from __future__ import annotations

from procintel.auth import store as accounts
from procintel.workspace import export, plans, store
from procintel.workspace.errors import Problem, invalid, not_found, unavailable

BRIEF, REVIEW = "brief", "review"
NOT_IN_BRIEF = (("delay_risk", "There is no risk model yet."), ("predicted", "There is no forecast model."),
                ("milestones", "A plan holds no milestones yet."), ("evidence", "No evidence records are loaded."))


def _person(username: str) -> dict:
    account = accounts.get_user(username)
    return {"id": username, "name": username, "role": account["role"] if account else "planner"}


def _reviews(brief: dict) -> list[dict]:
    """Every review of this brief, all versions, in the order asked."""
    found = [r for r in store.all_of(REVIEW, brief["owner"]) if r["brief_id"] == brief["id"]]
    return sorted(found, key=lambda r: (r["created_at"], r["id"]))


def _public(review: dict) -> dict:
    return {"id": review["id"], "reviewer": _person(review["reviewer_id"]), "status": review["status"],
            "message": review["message"], "comment": review["comment"], "responded_at": review["responded_at"]}


def _access(user: str, brief_id: str) -> dict:
    """The brief, for its owner or a reviewer. To anyone else it does not exist."""
    for owner, brief in store.anyones(BRIEF, brief_id):
        if owner == user or any(r["reviewer_id"] == user for r in _reviews(brief)):
            return brief
    raise not_found("brief")


def _owned(user: str, brief_id: str) -> dict:
    brief = _access(user, brief_id)
    if brief["owner"] != user:
        raise Problem(403, "not_allowed", "Only the person who made the brief can do this")
    return brief


def _compose(brief: dict) -> dict:
    plan = store.get("plan", brief["owner"], brief["plan_id"])
    asked = [r for r in _reviews(brief) if r["version"] == brief["version"]]
    signatures = [{"person": _person(r["reviewer_id"]), "signed_at": None,
                   "status": "approved" if r["status"] == "approved" else "waiting"} for r in asked]
    return {"id": brief["id"], "version": brief["version"], "status": brief["status"], "plan_id": plan["id"],
            "name": plan["name"], "country": plan["country"], "sector": plan["sector"], "method": plan["method"],
            "budget_status": plan["budget_status"], "delay_risk": None, "predicted": None, "milestones": [],
            "evidence": [], "signatures": signatures,
            "sections": [{k: s[k] for k in ("id", "title", "content")}
                         for s in (plans.section(plan, name) for name in plans.SECTIONS)],
            "unavailable": unavailable(*NOT_IN_BRIEF)}


def view(user: str, brief_id: str, version: int | None = None) -> tuple[dict, str]:
    """(the brief, its ETag)."""
    brief = _access(user, brief_id)
    wanted = version or brief["version"]
    plan_version = store.get("plan", brief["owner"], brief["plan_id"])["version"]
    etag = f'"{brief["version"]}-{brief["rev"]}-{plan_version}"'
    if copy := brief["signed"].get(str(wanted)):
        return copy, etag
    if wanted != brief["version"]:
        raise not_found("brief version")
    return _compose(brief), etag


def create(user: str, plan_id: str) -> tuple[dict, str]:
    """A plan has one brief: asking again returns it."""
    with store.locked():
        store.get("plan", user, plan_id)
        held = next((b for b in store.all_of(BRIEF, user) if b["plan_id"] == plan_id), None)
        if not held:
            held = store.create(BRIEF, user, {"plan_id": plan_id, "owner": user, "version": 1, "status": "draft",
                                              "rev": 1, "signed": {}})
    return view(user, held["id"])


def reviews(user: str, brief_id: str) -> dict:
    brief = _access(user, brief_id)
    return {"items": [_public(r) for r in _reviews(brief) if r["version"] == brief["version"]]}


def request_review(user: str, brief_id: str, reviewer_id: str, message: str | None) -> dict:
    with store.locked():
        brief = _owned(user, brief_id)
        if brief["status"] == "signed":
            raise Problem(409, "signed", "This version is signed. Start a new version to ask for a review")
        account = accounts.get_user(reviewer_id)
        if not account or not account["active"]:
            raise invalid("reviewer_id", "there is no PRISM account with this username")
        if reviewer_id == user:
            raise invalid("reviewer_id", "you cannot review your own brief")
        if any(r["reviewer_id"] == reviewer_id and r["version"] == brief["version"] for r in _reviews(brief)):
            raise Problem(409, "already_asked", "This person has already been asked")
        made = store.create(REVIEW, user, {"brief_id": brief_id, "version": brief["version"], "reviewer_id": reviewer_id,
                                           "status": "waiting", "message": message, "comment": None,
                                           "responded_at": None})
        store.update(BRIEF, user, brief_id, {"status": "in_review", "rev": brief["rev"] + 1})
    return _public(made)


def respond(user: str, brief_id: str, review_id: str, status: str, comment: str | None) -> dict:
    with store.locked():
        brief = _access(user, brief_id)
        review = next((r for r in _reviews(brief) if r["id"] == review_id), None)
        if not review:
            raise not_found("review")
        if review["reviewer_id"] != user:
            raise Problem(403, "not_allowed", "Only the named reviewer can answer")
        if brief["status"] == "signed" or review["version"] != brief["version"]:
            raise Problem(409, "signed", "This version can no longer be reviewed")
        if status == "changes_requested" and not (comment or "").strip():
            raise invalid("comment", "say what should change")
        saved = store.update(REVIEW, brief["owner"], review_id,
                             {"status": status, "comment": comment, "responded_at": store.now()})
        store.update(BRIEF, brief["owner"], brief_id, {"rev": brief["rev"] + 1})
    return _public(saved)


def sign(user: str, brief_id: str, if_match: str) -> tuple[dict, str]:
    with store.locked():
        brief = _owned(user, brief_id)
        content, etag = view(user, brief_id)
        if if_match.removeprefix("W/").strip('"') != etag.strip('"'):
            raise Problem(412, "changed", "Changed by someone else. Reload and try again")
        if brief["status"] == "signed":
            raise Problem(409, "signed", "This version is already signed")
        asked = [r for r in _reviews(brief) if r["version"] == brief["version"]]
        if not asked or any(r["status"] != "approved" for r in asked):
            raise Problem(409, "reviews_incomplete", "Every review must be approved before signing")
        at = store.now()
        copy = {**content, "status": "signed",
                "signatures": [{**s, "status": "approved"} for s in content["signatures"]]
                + [{"person": _person(user), "status": "signed", "signed_at": at}]}
        store.update(BRIEF, user, brief_id, {"status": "signed", "rev": brief["rev"] + 1,
                                             "signed": {**brief["signed"], str(brief["version"]): copy}})
        plan = store.get("plan", user, brief["plan_id"])
        store.update("plan", user, brief["plan_id"], {"status": "signed", "signed_at": at, "version": plan["version"] + 1})
    return view(user, brief_id)


def new_version(user: str, brief_id: str) -> tuple[dict, str]:
    with store.locked():
        brief = _owned(user, brief_id)
        if brief["status"] != "signed":
            raise Problem(409, "not_signed", "A new version starts from a signed one")
        store.update(BRIEF, user, brief_id, {"status": "draft", "version": brief["version"] + 1, "rev": brief["rev"] + 1})
        plan = store.get("plan", user, brief["plan_id"])
        store.update("plan", user, brief["plan_id"],
                     {"status": "in_progress", "signed_at": None, "version": plan["version"] + 1})
    return view(user, brief_id)


def start_export(user: str, brief_id: str, format: str) -> dict:
    brief, _ = view(user, brief_id)
    lines = [["title", brief["name"]], ["text", f"Version {brief['version']}, {brief['status'].replace('_', ' ')}"]]
    lines += [["text", f"{label}: {brief[key] or 'not set'}"]
              for label, key in (("Country", "country"), ("Sector", "sector"), ("Method", "method"))]
    for part in brief["sections"]:
        lines += [["heading", part["title"]], *[["text", t] for t in (part["content"] or "Nothing written yet.").split("\n")]]
    for s in brief["signatures"]:
        lines.append(["text", f"{s['person']['name']}: {s['status']} {s['signed_at'] or ''}".strip()])
    return export.make(user, lines, format)
