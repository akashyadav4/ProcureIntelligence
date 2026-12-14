"""Runtime settings (procintel.api.config): values, saved profiles, and the search-quality comparison."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path
from fastapi.responses import JSONResponse

import os
import time

from procintel.api import config, model_keys, model_profiles
from procintel.api.state import state
from procintel.core import llm, provider_keys
from procintel.learning import evaluate

from procintel.api.schemas import (CompareRequest, ConfigResponse, ConfigUpdate, ModelKey, ModelProfileSave, ModelTest,
                                   ProfileApply, ProfileSave, ProviderKey)

router = APIRouter()


@router.get(
    "/config",
    response_model=ConfigResponse,
    summary="List every setting",
    description="""**Who:** admin. No input.

Returns `settings`: one row per setting with `key`, `label`, `group`, `type`, `value`, `default`,
`editable`, `note` (plain words), `detail` (technical), and `min`/`max` for numbers.
Settings that cannot change safely at runtime are listed with `editable: false`. API keys are never returned.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/config.md""",
)
def get_config() -> dict:
    return {"settings": config.listing()}


@router.put(
    "/config",
    response_model=ConfigResponse,
    summary="Change one or more settings",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Send `values` (a map of setting key to new value). All values are checked first; none is applied if any fails.
A change applies to the next request without a restart. `save: true` also writes it to `data/config.json` so it survives a restart.
Returns the full settings list, as `GET /config`.

**Errors:** 400 invalid settings (unknown key, read-only, or a bad value; `detail` says which).

Full guide: docs/api/config.md""",
    responses={400: {"description": "Invalid settings; nothing was applied. detail maps each key to the reason."}},
)
def put_config(req: ConfigUpdate) -> dict:
    errors = config.update(req.values, save=req.save)
    if errors:
        return JSONResponse({"error": "invalid settings", "detail": errors}, status_code=400)
    return {"settings": config.listing()}


@router.get(
    "/config/profiles",
    summary="List saved setting profiles",
    description="""**Who:** admin. No input.

Returns `profiles`: each has `name`, `values` (what the profile stores) and `differs` (entries that differ from the current settings).

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/config.md""",
)
def get_profiles() -> dict:
    return {"profiles": config.profiles()}


@router.post(
    "/config/profiles",
    summary="Save current settings as a profile",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Stores the current settings under `name` (1 to 60 characters) so they can be applied later in one step.
Returns the updated `profiles` list.

**Errors:** 400 invalid name.

Full guide: docs/api/config.md""",
    responses={400: {"description": "The profile name is not valid."}},
)
def post_profile(req: ProfileSave) -> dict:
    try:
        config.save_profile(req.name)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"profiles": config.profiles()}


@router.post(
    "/config/profiles/{name}/apply",
    response_model=ConfigResponse,
    summary="Apply a saved profile",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Applies the profile named in the path. `save: true` also keeps the result across restarts.
Returns the full settings list after the change.

**Errors:** 400 profile not applied (`detail` says why).

Full guide: docs/api/config.md""",
    responses={400: {"description": "The profile could not be applied; detail says why."}},
)
def apply_profile(name: Annotated[str, Path(description="Name of the saved profile to apply.")], req: ProfileApply) -> dict:
    errors = config.apply_profile(name, save=req.save)
    if errors:
        return JSONResponse({"error": "profile not applied", "detail": errors}, status_code=400)
    return {"settings": config.listing()}


@router.delete(
    "/config/profiles/{name}",
    summary="Delete a saved profile",
    description="""**Who:** admin. Removes the profile named in the path. Current settings are not changed.

Returns the remaining `profiles`.

**Errors:** 404 no profile with this name.

Full guide: docs/api/config.md""",
    responses={404: {"description": "No profile with this name."}},
)
def delete_profile(name: Annotated[str, Path(description="Name of the saved profile to delete.")]) -> dict:
    if not config.delete_profile(name):
        return JSONResponse({"error": "no profile with this name"}, status_code=404)
    return {"profiles": config.profiles()}


@router.post(
    "/config/compare",
    summary="Compare search quality under new values",
    description="""**Who:** admin. Nothing is applied or saved.

Measures keyword and hybrid precision@5 and recall@10 over the evaluation questions, under the current settings and under the given `values`.
Returns `before` and `after`. Answers are not re-run (that would take about 90 minutes).

**Errors:** 400 invalid settings.

Full guide: docs/api/config.md""",
    responses={400: {"description": "Invalid settings in values; detail maps each key to the reason."}},
)
def post_compare(req: CompareRequest) -> dict:
    """Search quality under the current settings and under the given values (not applied): keyword and hybrid
    precision@5 and recall@10 over the evaluation questions. Answers are not re-run (that takes about 90 minutes)."""
    out = config.compare(req.values, lambda: evaluate.retrieval_metrics(state().retriever))
    if "errors" in out:
        return JSONResponse({"error": "invalid settings", "detail": out["errors"]}, status_code=400)
    return out


@router.get(
    "/config/keys",
    summary="Show which model keys are set",
    description="""**Who:** admin. No input.

Returns `keys`: per model role (`llm`, `judge`, `batch`, `embed`) whether an API key is set and where it comes from (this page or the environment).
The key itself is never returned.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/config.md""",
)
def get_keys() -> dict:
    """Per model: whether an API key is set and where from (this page or the environment). Never the key."""
    return {"keys": model_keys.status()}


@router.put(
    "/config/keys/{role}",
    summary="Set a model's API key",
    description="""**Who:** admin. The key is write-only: it is never shown again.

`role` is the model role (`llm` answers, `judge` checks, `batch` background work, `embed` embeddings); `value` is the key (8 to 512 characters).
The next call to that model uses it. Returns the updated `keys` status.

**Errors:** 400 unknown role or invalid key.

Full guide: docs/api/config.md""",
    responses={400: {"description": "Unknown role or invalid key."}},
)
def put_key(role: Annotated[str, Path(description="Model role: llm (answers), judge (checks), batch (background work) or embed (embeddings).")], req: ModelKey) -> dict:
    """Set a model's API key (write-only); the next call to that model uses it."""
    try:
        model_keys.put(role, req.value)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"keys": model_keys.status()}


@router.delete(
    "/config/keys/{role}",
    summary="Remove a model's saved API key",
    description="""**Who:** admin. Removes a key set on this page. A key from the environment (.env), if any, applies again.

Returns the updated `keys` status.

**Errors:** 400 unknown role.

Full guide: docs/api/config.md""",
    responses={400: {"description": "Unknown role."}},
)
def delete_key(role: Annotated[str, Path(description="Model role: llm (answers), judge (checks), batch (background work) or embed (embeddings).")]) -> dict:
    """Remove a key set on this page (a key from .env, if any, applies again)."""
    try:
        model_keys.remove(role)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"keys": model_keys.status()}


TEST_PROMPT = "In one short sentence, what is a procurement plan? Answer in English."
PREFIX = {"llm": llm.ANSWER, "judge": llm.JUDGE, "batch": llm.BATCH}


def _test_embedding() -> dict:
    """Embed one short sentence with the embedding model as it is set now and report the size of the vector."""
    from procintel.core import embed
    model = embed.model_name()
    if not model:
        return {"ok": False, "model": None, "error": "no embedding model is set"}
    started = time.monotonic()
    try:
        vec = embed.embed(["a short sentence to test the embedding model"])
    except Exception as e:   # noqa: BLE001 - the error is the result
        msg = f"{type(e).__name__}: {e}"
        for key in (os.environ.get("PROCINTEL_EMBED_API_KEY"),
                    provider_keys.get(provider_keys.provider_of(model, os.environ.get("PROCINTEL_EMBED_API_BASE")))):
            if key:
                msg = msg.replace(key, "<key>")
        return {"ok": False, "model": model, "seconds": round(time.monotonic() - started, 1), "error": msg[:500]}
    return {"ok": True, "model": model, "address": os.environ.get("PROCINTEL_EMBED_API_BASE") or "(the provider's own)",
            "seconds": round(time.monotonic() - started, 1), "reply": f"a vector of {vec.shape[1]} numbers"}


@router.post(
    "/config/model-test",
    summary="Send a test question to a model",
    description="""**Who:** admin. Sends one short question to the model of the chosen `role` (`llm`, `judge` or `batch`) as it is set now; for `embed` it embeds one short sentence and the `reply` states the size of the vector.

Returns `ok`, `model`, `address`, `seconds` and the `reply` (or an `error` with any key replaced).
A failed call still returns 200 with `ok: false`; it is the result, not a server error.

**Errors:** 422 for an unknown role.

Full guide: docs/api/config.md""",
)
def post_model_test(req: ModelTest) -> dict:
    """Send one short question to a model as it is set now (name, address, key) and report the reply and the time it
    took, so a switch can be checked at once. A key in an error message is replaced before the message is returned."""
    if req.role == "embed":
        return _test_embedding()
    prefix = PREFIX[req.role]
    model = llm.model_name(prefix) or (llm.model_name() if req.role == "batch" else None)
    if not model:
        return {"ok": False, "model": None, "error": "no model is set for this role"}
    if req.role == "batch" and not llm.model_name(prefix):
        prefix = llm.ANSWER          # background work uses the answer model when it has none of its own
    started = time.monotonic()
    try:
        reply = llm.complete("You are a concise assistant.", TEST_PROMPT, prefix=prefix, max_tokens=300, timeout=90)
    except Exception as e:   # noqa: BLE001 - the error is the result
        msg = f"{type(e).__name__}: {e}"
        for key in (os.environ.get(f"{prefix}_API_KEY"),
                    provider_keys.get(provider_keys.provider_of(model, os.environ.get(f"{prefix}_API_BASE")))):
            if key:
                msg = msg.replace(key, "<key>")
        return {"ok": False, "model": model, "seconds": round(time.monotonic() - started, 1), "error": msg[:500]}
    return {"ok": True, "model": model, "address": os.environ.get(f"{prefix}_API_BASE") or "(the provider's own)",
            "seconds": round(time.monotonic() - started, 1), "reply": reply.strip()[:400]}


@router.get(
    "/config/provider-keys",
    summary="Show which provider keys are saved",
    description="""**Who:** admin. No input.

Returns `providers`: for each provider whether a key is saved. The key is never returned.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/config.md""",
)
def get_provider_keys() -> dict:
    """Which providers have a saved key (never the key)."""
    return {"providers": provider_keys.status()}


@router.put(
    "/config/provider-keys/{provider}",
    summary="Save a provider's API key",
    description="""**Who:** admin. Saves a provider's key once; every model of that provider uses it from the next call. Write-only.

`value` is the key (8 to 512 characters). Returns the updated `providers` status.

**Errors:** 400 unknown provider or invalid key.

Full guide: docs/api/config.md""",
    responses={400: {"description": "Unknown provider or invalid key."}},
)
def put_provider_key(provider: Annotated[str, Path(description="Provider name, as listed by GET /config/provider-keys.")], req: ProviderKey) -> dict:
    """Save a provider's key once; every model of that provider uses it from the next call."""
    try:
        provider_keys.put(provider, req.value)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"providers": provider_keys.status()}


@router.delete(
    "/config/provider-keys/{provider}",
    summary="Remove a provider's saved key",
    description="""**Who:** admin. Removes the saved key of the provider named in the path.

Returns the updated `providers` status.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/config.md""",
)
def delete_provider_key(provider: Annotated[str, Path(description="Provider name, as listed by GET /config/provider-keys.")]) -> dict:
    provider_keys.remove(provider)
    return {"providers": provider_keys.status()}


@router.get(
    "/config/model-profiles",
    summary="List saved model profiles",
    description="""**Who:** admin. No input.

Returns `profiles`: saved one-click switches of the answer model (name, address, options).

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/config.md""",
)
def get_model_profiles() -> dict:
    return {"profiles": model_profiles.listing()}


@router.post(
    "/config/model-profiles",
    summary="Save the answer model as a profile",
    description="""**Who:** admin. Saves the answer model as it is set now (name, address, options) under `name`, as a one-click switch.

Returns the updated `profiles` list.

**Errors:** 400 invalid name.

Full guide: docs/api/config.md""",
    responses={400: {"description": "The profile name is not valid."}},
)
def post_model_profile(req: ModelProfileSave) -> dict:
    """Save the answer model as it is set now (name, address, options) as a one-click switch."""
    try:
        return {"profiles": model_profiles.save(req.name)}
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.post(
    "/config/model-profiles/{name}/apply",
    summary="Switch to a saved model profile",
    description="""**Who:** admin. Switches the answer model to the profile named in the path; kept after a restart. Other settings are not touched.

Returns `settings` and `profiles`.

**Errors:** 400 not switched (`detail` says why).

Full guide: docs/api/config.md""",
    responses={400: {"description": "The model could not be switched; detail says why."}},
)
def apply_model_profile(name: Annotated[str, Path(description="Name of the saved model profile to switch to.")]) -> dict:
    """Switch the answer model to a saved profile; kept after a restart. Other settings are not touched."""
    errors = model_profiles.apply(name)
    if errors:
        return JSONResponse({"error": "not switched", "detail": errors}, status_code=400)
    return {"settings": config.listing(), "profiles": model_profiles.listing()}


@router.delete(
    "/config/model-profiles/{name}",
    summary="Delete a saved model profile",
    description="""**Who:** admin. Removes the model profile named in the path.

Returns the remaining `profiles`.

**Errors:** 404 no model profile with this name.

Full guide: docs/api/config.md""",
    responses={404: {"description": "No model profile with this name."}},
)
def delete_model_profile(name: Annotated[str, Path(description="Name of the saved model profile to delete.")]) -> dict:
    if not model_profiles.remove(name):
        return JSONResponse({"error": "no model profile with this name"}, status_code=404)
    return {"profiles": model_profiles.listing()}
