"""Runtime settings the configuration page can view and change.

Each setting is either an environment variable that the code reads on every call (model names, endpoints) or a module
constant read on every call (thresholds, retrieval sizes), so a change applies to the next request without a restart.
The embedding model and its dimensions must match the stored passage vectors, so they can be set only while no vectors are stored
(before the first data build) or to the value the stored vectors were made with; otherwise changing them means embedding again.

API keys are never listed or editable here. Saved overrides live in data/config.json and are applied at startup.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Callable

from procintel.answering import answer, retrieve
from procintel.core import embed, gateway, intake, llm, paths, scope, shared_state, visibility
from procintel.ingestion import chunk
from procintel.jobs import handlers, retention, worker as jobs_worker
from procintel.learning import feedback_review
from procintel.prediction import assess

SAVED = paths.CONFIG_FILE
PROFILES = paths.PROFILES_FILE  # named sets of settings


@dataclass
class Setting:
    key: str
    label: str
    group: str
    type: str  # "str" | "url" | "json" | "int" | "float" | "date"
    get: Callable[[], Any]
    set: Callable[[Any], None] | None  # None: read-only
    note: str
    min: float | None = None
    max: float | None = None
    default: Any = field(default=None)
    guard: Callable[[Any], None] | None = None   # raises ValueError for a value that must not be applied now (checked before anything is applied)


def _env(name: str) -> tuple[Callable[[], Any], Callable[[Any], None]]:
    def put(v):
        if v in (None, ""):
            os.environ.pop(name, None)
        else:
            os.environ[name] = v
    return (lambda: os.environ.get(name) or ""), put


def _stored_vectors(column: str) -> set[str]:
    """The distinct models (or sizes) of the passage vectors already stored; empty when there are none or no table yet."""
    from procintel.core import db
    try:
        con = db.connect(read_only=True)
        try:
            return {str(v) for (v,) in con.execute(f"SELECT DISTINCT {column} FROM chunk_vec").fetchall()}
        finally:
            con.close()
    except Exception:  # noqa: BLE001 - no database or no vectors yet: nothing to protect
        return set()


def _embed_guard(column: str, what: str) -> Callable[[Any], None]:
    """An embedding setting may change only while it cannot orphan stored vectors: when none are stored, or when the new value
    is the one they were made with (so a saved value is accepted again after a restart)."""
    def check(v):
        text = "" if v in (None, "") else str(v)
        stored = _stored_vectors(column)
        if stored and stored != {text}:
            raise ValueError(f"the stored passage vectors were made with {what} {', '.join(sorted(stored))}; a different one would make search "
                             "poor until every passage is embedded again. Change it in .env, then run a refresh from the Jobs page")
    return check


def _source_guard(v: Any) -> None:
    """The model source is custom or gateway. Search vectors are tied to one embedding model: a switch that would change
    it while vectors are stored is refused (same reason as the embedding settings)."""
    text = "" if v in (None, "") else str(v).strip().lower()
    if text not in ("", "custom", "gateway"):
        raise ValueError("choose custom or gateway")
    if (text or "custom") == gateway.mode():
        return   # no change: nothing to protect (a saved profile or a restart sets the same source again)
    if text == "gateway" and gateway.missing():
        raise ValueError(gateway.status_text())
    target = (gateway.role_model("EMBED") if text == "gateway" else os.environ.get("PROCINTEL_EMBED_MODEL")) or ""
    stored = _stored_vectors("model")
    if stored and stored != {target}:
        raise ValueError(f"the stored passage vectors were made with {', '.join(sorted(stored))}; the {text or 'custom'} source would use "
                         f"{target or 'no embedding model'}, which would make search poor until every passage is embedded again. Use the same "
                         "embedding model on both sides (PROCINTEL_GATEWAY_EMBED_MODEL in .env), or embed again from the Jobs page first")


def _scope_mode_guard(v: Any) -> None:
    if v not in (None, "", "on", "off"):
        raise ValueError("choose on or off")


def _env_int(name: str) -> tuple[Callable[[], Any], Callable[[Any], None]]:
    get, put = _env(name)
    return get, (lambda v: put("" if v in (None, "") else str(v)))


def _attr(module, name: str) -> tuple[Callable[[], Any], Callable[[Any], None]]:
    return (lambda: getattr(module, name)), (lambda v: setattr(module, name, v))


def _settings() -> list[Setting]:
    out = [
        Setting("model_source", "Model source", "Models", "str", gateway.mode, _env("PROCINTEL_MODEL_SOURCE")[1],
                "custom: the models, endpoints and keys on this page. gateway: every model comes from the company gateway, set in "
                ".env only (PROCINTEL_GATEWAY_*); the fields below are then not used.", guard=_source_guard, default="custom"),
        Setting("gateway_status", "Company gateway", "Models", "str", gateway.status_text, None,
                "What .env provides for gateway mode (names only, never values)."),
        *[Setting(f"gateway_{r.lower()}_model", f"Gateway {r.lower()} model", "Models", "str",
                  (lambda r=r: gateway.role_model(r) or ""), None, f"PROCINTEL_GATEWAY_{r}_MODEL in .env.") for r in gateway.ROLES],
        Setting("llm_model", "Answer model", "Models", "str", *_env("PROCINTEL_LLM_MODEL"),
                "LiteLLM model string, e.g. openai/saluki-27b. Empty: answers are quoted sentences."),
        Setting("llm_api_base", "Answer model endpoint", "Models", "url", *_env("PROCINTEL_LLM_API_BASE"),
                "OpenAI-compatible endpoint, e.g. http://127.0.0.1:8080/v1"),
        Setting("llm_extra_body", "Answer model extra options", "Models", "json", *_env("PROCINTEL_LLM_EXTRA_BODY"),
                'JSON merged into each request, e.g. {"chat_template_kwargs": {"enable_thinking": false}}'),
        Setting("llm_temperature", "Answer temperature", "Models", "float", *_attr(llm, "TEMPERATURE"),
                "0 = deterministic", 0, 2),
        Setting("llm_max_tokens", "Answer max tokens", "Models", "int", *_attr(llm, "MAX_TOKENS"),
                "A reply cut at this limit is treated as a failure, not an answer", 64, 8192),
        Setting("judge_model", "Independent judge model", "Models", "str", *_env("PROCINTEL_JUDGE_MODEL"),
                "Evaluation only: a second model that checks answer sentences, e.g. openai/qwen3-vl-8b. Empty: the "
                "answer model is the only judge."),
        Setting("judge_api_base", "Independent judge endpoint", "Models", "url", *_env("PROCINTEL_JUDGE_API_BASE"),
                "OpenAI-compatible endpoint of the judge model"),
        Setting("judge_extra_body", "Independent judge extra options", "Models", "json", *_env("PROCINTEL_JUDGE_EXTRA_BODY"),
                "JSON merged into each judge request"),
        Setting("batch_model", "Background jobs model", "Models", "str", *_env("PROCINTEL_BATCH_MODEL"),
                "The model for tagging passages, evaluations and prompt tests (LiteLLM string). Empty: the answer model, "
                "and jobs that use it wait for quiet. Another model or endpoint: those jobs run at any time, so users are never slowed"),
        Setting("batch_api_base", "Background jobs endpoint", "Models", "url", *_env("PROCINTEL_BATCH_API_BASE"),
                "OpenAI-compatible endpoint of that model. Empty: the answer model's. The API key is PROCINTEL_BATCH_API_KEY in .env"),
        Setting("batch_extra_body", "Background jobs extra options", "Models", "json", *_env("PROCINTEL_BATCH_EXTRA_BODY"),
                "JSON merged into the request body for that model. Empty: the answer model's, if it is the same model"),
        Setting("decide_api_base", "Decision model endpoint", "Models", "url", *_env("PROCINTEL_DECIDE_API_BASE"),
                "llama-server with /v1/systemone. Empty: evidence and support are checked by word overlap."),
        Setting("embed_model", "Embedding model", "Models", "str", lambda: embed.model_name() or "", _env("PROCINTEL_EMBED_MODEL")[1],
                "LiteLLM model string, e.g. openai/embeddinggemma-2 (a server of your own, with its endpoint below) or "
                "openai/text-embedding-3-small (hosted: save the provider's key above). Set it before the first data build; "
                "once passages are embedded it can only change by embedding them again (.env, then a refresh). Empty: search by keywords only.",
                guard=_embed_guard("model", "model")),
        Setting("embed_api_base", "Embedding model endpoint", "Models", "url", *_env("PROCINTEL_EMBED_API_BASE"),
                "OpenAI-compatible endpoint of the embedding model, e.g. http://127.0.0.1:8081/v1. Empty: the provider's own address. "
                "The API key is the embedding key on this page."),
        Setting("embed_dim", "Embedding dimensions", "Models", "int", embed.dim, _env_int("PROCINTEL_EMBED_DIM")[1],
                "How many numbers describe a passage (default 256; EmbeddingGemma keeps its first 256). The model must return at least this many.",
                16, 4096, guard=_embed_guard("dim", "dimensions")),
        Setting("first_build_reports", "Reports to load first", "Background work", "int",
                lambda: int(os.environ.get("PROCINTEL_FIRST_BUILD_ICRS") or intake.FIRST_BUILD_REPORTS), _env_int("PROCINTEL_FIRST_BUILD_ICRS")[1],
                "How many of the newest completion reports the first data build loads (default 120). Only the first build uses it: "
                "a small number such as 20 makes a quick first try. Set it before switching data intake on.", 1, 1000),
        Setting("only_projects", "Only these projects", "Background work", "str", *_env(scope.ENV),
                "Project ids separated by commas, for example P133195. Empty: no limit. With ids, the data build loads only the "
                "completion reports of those projects (a small test data set), and the notices, contract awards and country "
                "indicators follow from them. Set it before switching data intake on; a bad id is refused.", guard=scope.check),
        Setting("scope_mode", "Dev mode: limit the API to chosen projects", "Data scope", "str",
                lambda: "on" if visibility.mode_on() else "off", lambda v: _env("PROCINTEL_SCOPE_MODE")[1]("on" if v == "on" else ""),
                "on: the roles below see only the projects below, in every answer of the API. off: everyone sees all projects.",
                guard=_scope_mode_guard, default="off"),
        Setting("scope_projects", "Dev mode: projects shown", "Data scope", "str",
                lambda: ",".join(visibility.parse_projects(os.environ.get("PROCINTEL_SCOPE_PROJECTS", ""))),
                lambda v: _env("PROCINTEL_SCOPE_PROJECTS")[1](",".join(visibility.check_projects(v))),
                "Project ids separated by commas, e.g. P124639,P167817. The data of these projects must be loaded.",
                guard=lambda v: visibility.check_projects(v) and None),
        Setting("scope_roles", "Dev mode: roles that are limited", "Data scope", "str",
                lambda: ",".join(sorted(visibility.roles())),
                lambda v: _env("PROCINTEL_SCOPE_ROLES")[1](",".join(visibility.check_roles(v))),
                "planner, admin, or both. An admin keeps the whole data unless admin is listed here.",
                guard=lambda v: visibility.check_roles(v) and None, default="planner"),
        Setting("scope_status", "Dev mode: current state", "Data scope", "str", visibility.status, None,
                "What the three settings above do together."),
        Setting("search_k", "Passages retrieved per question", "Retrieval", "int", *_attr(answer, "SEARCH_K"),
                "Candidates before the evidence check", 1, 50),
        Setting("pool", "Candidates per ranking before fusion", "Retrieval", "int", *_attr(retrieve, "POOL"),
                "Taken from BM25 and from vector search, then merged", 5, 500),
        Setting("rrf_k", "Rank fusion constant", "Retrieval", "int", *_attr(retrieve, "RRF_K"),
                "Higher values flatten the difference between top and lower ranks (60 is the usual choice)", 1, 1000),
        Setting("min_evidence", "Second-search trigger", "Retrieval", "int", *_attr(answer, "MIN_EVIDENCE"),
                "With fewer evidence passages than this, the question is rephrased by the answer model and searched "
                "again (0 = never)", 0, 12),
        Setting("max_passages", "Evidence passages per answer", "Evidence", "int", *_attr(answer, "MAX_PASSAGES"),
                "Passages kept as evidence and shown to the answer model", 1, 12),
        Setting("clarify", "Clarify questions before searching", "Retrieval", "int", *_attr(answer, "CLARIFY"),
                "1: the answer model first rewrites a casual or unclear question as a clear one (~2 s) and the rest of "
                "the answer works from that; 0: the question as typed", 0, 1),
        Setting("vocab_step", "Rephrase questions in the reports' words", "Retrieval", "int", *_attr(answer, "VOCAB_STEP"),
                "1: the answer model rephrases each question in the reports' vocabulary and both are searched (~2 s); "
                "0: the question only, rephrased just when evidence is thin", 0, 1),
        Setting("llm_gate", "Evidence judged by the answer model", "Evidence", "int", *_attr(answer, "LLM_GATE"),
                "1: the answer model picks the evidence passages in one call (more precise, ~14 s); 0: the decision "
                "model judges each passage (~0.4 s)", 0, 1),
        Setting("decide_min", "Decision threshold", "Evidence", "float", *_attr(answer, "DECIDE_MIN"),
                "Probability needed for 'relevant' and 'supported' (decision model)", 0.05, 0.99),
        Setting("grounding_min", "Word-overlap threshold", "Evidence", "float", *_attr(answer, "GROUNDING_MIN"),
                "Fallback without a decision model: share of a sentence's words that must be in its citation", 0, 1),
        Setting("jobs_idle_seconds", "Free time before background jobs use a model", "Background jobs", "int",
                *_attr(jobs_worker, "IDLE_SECONDS"),
                "Seconds the models a job uses (background model, embeddings, decision model) must have served no user "
                "before the job starts; a user request to one of them pauses it after its current step (procintel.core.busy). "
                "With separate worker processes: seconds without any request", 1, 86400),
        Setting("jobs_max_wait_seconds", "Longest a job waits for quiet", "Background jobs", "int",
                *_attr(jobs_worker, "MAX_WAIT_SECONDS"),
                "With users active all day, quiet never comes: a job that has waited this long runs anyway (background "
                "jobs, such as evaluations, wait 12 times as long). Jobs that do not use the models (change detection, "
                "drift check, retention, retraining) never wait for quiet", 60, 604800),
        Setting("demote_min", "Flags before a citation is demoted", "Background jobs", "int",
                *_attr(feedback_review, "DEMOTE_MIN"),
                "Separate responses that must flag a passage as a wrong citation before search moves it to the end "
                "of its results (applied by the next feedback review job)", 1, 100),
        Setting("not_a_lesson_min", "Precedent filter threshold", "Assess", "float", *_attr(assess, "NOT_A_LESSON_MIN"),
                "Tag confidence above which a 'no problem' passage is not shown as a precedent (1 = never filter)", 0.5, 1),
        Setting("drift_min_new", "Drift check: minimum new packages", "Background jobs", "int",
                *_attr(handlers, "MIN_NEW"), "Fewer packages labelled since training than this: too few to judge the "
                "model on", 1, 10000),
        Setting("drift_growth", "Drift check: retrain on growth", "Background jobs", "float",
                *_attr(handlers, "GROWTH"), "Retrain when the newly labelled packages reach this share of the "
                "training set", 0.0, 1.0),
        Setting("drift_error_ratio", "Drift check: error ratio", "Background jobs", "float",
                *_attr(handlers, "ERROR_RATIO"), "Retrain when the error on new packages exceeds the cross-validated "
                "error by this factor", 1.0, 10.0),
        Setting("retention_days", "Keep logs and history (days)", "Background jobs", "int", *_attr(retention, "RETENTION_DAYS"),
                "Event history, finished jobs, cached API responses, refresh logs, unpromoted shadow builds and the "
                "response log and feedback older than this are deleted by the daily retention job", 1, 3650),
        Setting("pilot_until", "Pilot runs until (YYYY-MM-DD)", "Background jobs", "date", *_attr(retention, "PILOT_UNTIL"),
                "While a pilot runs, the response log and feedback are kept whole (its KPIs span its length); empty: "
                "no pilot"),
        Setting("chunk_max_chars", "Passage size limit (characters)", "Index", "int", *_attr(chunk, "MAX_CHARS"),
                "Longer paragraphs are split; applies at the next refresh (the passages are rebuilt and re-embedded)",
                300, 4000),
        Setting("flat_numbers", "Flattened table: share of numbers", "Index", "float", *_attr(chunk, "FLAT_NUMBERS"),
                "A passage with at least this share of number tokens is treated as a table and left out of search; "
                "applies at the next refresh", 0.05, 1.0),
        Setting("flat_numbers_no_sentence", "Flattened table: share without sentences", "Index", "float",
                *_attr(chunk, "FLAT_NUMBERS_NO_SENTENCE"), "The same with almost no sentence boundary; applies at the "
                "next refresh", 0.05, 1.0),
        Setting("caption_numbers", "Captioned table: share of numbers", "Index", "float",
                *_attr(chunk, "CAPTION_NUMBERS"), "A passage starting with a table caption and at least this share of "
                "numbers is a table; applies at the next refresh", 0.0, 1.0),
    ]
    return out


_DEFAULTS = {s.key: s.get() for s in _settings()}


def _coerce(s: Setting, v: Any) -> Any:
    if s.type == "int":
        if isinstance(v, bool) or not isinstance(v, (int, float, str)):
            raise ValueError("expected a whole number")
        v = int(str(v).strip())
    elif s.type == "float":
        if isinstance(v, bool) or not isinstance(v, (int, float, str)):
            raise ValueError("expected a number")
        v = float(str(v).strip())
    else:
        v = "" if v is None else str(v).strip()
        if s.type == "url" and v and not v.startswith(("http://", "https://")):
            raise ValueError("expected an http:// or https:// URL")
        if s.type == "json" and v:
            json.loads(v)  # raises ValueError on bad JSON
        if s.type == "date" and v:
            date.fromisoformat(v)  # raises ValueError unless YYYY-MM-DD
    if s.min is not None and v < s.min or s.max is not None and v > s.max:
        raise ValueError(f"must be between {s.min:g} and {s.max:g}")
    return v


def listing() -> list[dict]:
    """Every setting as the settings page shows it: the plain label, group and note (procintel.api.config_text), with the
    technical description as `detail`."""
    from procintel.api.config_text import PLAIN
    out = []
    for s in _settings():
        label, group, note = PLAIN.get(s.key, (s.label, s.group, s.note))
        out.append({"key": s.key, "label": label, "group": group, "type": s.type, "value": s.get(),
                    "default": _DEFAULTS[s.key], "editable": s.set is not None, "note": note, "detail": s.note,
                    "min": s.min, "max": s.max})
    return out


def update(values: dict[str, Any], save: bool = False) -> dict[str, str]:
    """Validate every value first, then apply all (nothing applied if any fails). Returns {key: error} on failure."""
    by_key = {s.key: s for s in _settings()}
    errors, ready = {}, {}
    for k, v in values.items():
        s = by_key.get(k)
        if s is None:
            errors[k] = "unknown setting"
        elif s.set is None:
            errors[k] = "read-only here"
        else:
            try:
                ready[k] = _coerce(s, v)
                if s.guard:
                    s.guard(ready[k])
            except (ValueError, TypeError) as e:
                errors[k] = str(e) or "invalid value"
    if errors:
        return errors
    for k, v in ready.items():
        by_key[k].set(v)
    if save:
        current = {s.key: s.get() for s in _settings() if s.set is not None and s.get() != _DEFAULTS[s.key]}
        SAVED.parent.mkdir(parents=True, exist_ok=True)
        SAVED.write_text(json.dumps(current, indent=1))
        shared_state.applied("config")      # other processes re-read the file (core/shared_state.py); this one has it already
    return {}


def load_saved() -> dict[str, str]:
    """Apply data/config.json if present; returns errors for entries that no longer validate (those are skipped)."""
    if not SAVED.exists():
        return {}
    saved = json.loads(SAVED.read_text())
    errors = {}
    for k, v in saved.items():
        e = update({k: v})
        errors |= e
    return errors


def reload_saved() -> dict[str, str]:
    """Make this process match config.json as another process left it: every saved value applied, and every setting that is no longer
    saved back to the value this process started with (so removing a saved override in one replica removes it in all). Errors per key;
    a value that no longer validates is skipped."""
    saved = json.loads(SAVED.read_text()) if SAVED.exists() else {}
    errors: dict[str, str] = {}
    for s in _settings():
        if s.set is not None and s.key in _DEFAULTS:
            errors |= update({s.key: saved.get(s.key, _DEFAULTS[s.key])})
    return errors


def _read_profiles() -> dict[str, dict]:
    return json.loads(PROFILES.read_text()) if PROFILES.exists() else {}


def profiles() -> list[dict]:
    """Saved profiles with the settings each changes from the defaults."""
    return [{"name": n, "values": v, "differs": {k: x for k, x in v.items() if k in _DEFAULTS and x != _DEFAULTS[k]}}
            for n, v in sorted(_read_profiles().items())]


def save_profile(name: str) -> None:
    """Store every editable setting's current value under name (overwrites a profile of the same name)."""
    name = name.strip()
    if not name or len(name) > 60:
        raise ValueError("a profile name of 1 to 60 characters is needed")
    all_ = _read_profiles()
    all_[name] = {s.key: s.get() for s in _settings() if s.set is not None}
    PROFILES.parent.mkdir(parents=True, exist_ok=True)
    PROFILES.write_text(json.dumps(all_, indent=1))


def apply_profile(name: str, save: bool = False) -> dict[str, str]:
    """Apply a saved profile (all or nothing, like update); errors per key, or {"name": ...} if unknown."""
    all_ = _read_profiles()
    if name not in all_:
        return {"name": "no profile with this name"}
    known = {s.key for s in _settings() if s.set is not None}
    return update({k: v for k, v in all_[name].items() if k in known}, save=save)  # settings removed since are skipped


def delete_profile(name: str) -> bool:
    all_ = _read_profiles()
    if all_.pop(name, None) is None:
        return False
    PROFILES.write_text(json.dumps(all_, indent=1))
    return True


def compare(values: dict[str, Any], measure: Callable[[], dict]) -> dict:
    """measure() under the current settings and under values, then restore: {"before", "after"} or {"errors"}.
    Settings are module-wide, so a request served during the second measurement sees the candidate values."""
    previous = {s.key: s.get() for s in _settings() if s.set is not None}
    before = measure()
    errors = update(values)
    if errors:
        return {"errors": errors}
    try:
        after = measure()
    finally:
        update({k: previous[k] for k in values if k in previous})
    return {"before": before, "after": after}
