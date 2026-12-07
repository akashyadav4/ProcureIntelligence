"""The company model gateway, used instead of the models set on the admin page.

The Models page has a switch, "Model source": custom (the models, endpoints and keys saved on the page, the default) or
gateway. In gateway mode every model comes from the company's API gateway, and everything about it is read from the
environment (.env) only: the login, the addresses, the model names. None of it can be seen or changed from the browser.

Settings (all PROCINTEL_GATEWAY_*; names only, never values, are shown to the admin app):
  TENANT_ID, CLIENT_ID, CLIENT_SECRET, SCOPE   Azure AD client-credentials login; the bearer token is fetched here and
                                               renewed shortly before it expires. TOKEN: a fixed bearer token instead.
  SUBSCRIPTION_KEY    sent as Ocp-Apim-Subscription-Key when set (the gateway needs it for some models)
  HEADERS             optional JSON of more headers for every call, e.g. {"x-team-name": "..."}
  CHAT_URL            full address of the chat route, OpenAI format; {model} is replaced by the model name, e.g.
                      https://host/conversationalai/v2/openai/deployments/{model}/chat/completions?api-version=2024-12-01-preview
  EMBED_URL           full address of the embeddings route; {model} is replaced the same way
  EMBED_FORMAT        openai (default: {"model", "input"} and data[].embedding) or gemini ({"model", "content": {"parts": [...]}}
                      one text per call; the answer is read from embedding.values, embeddings[0].values or data[0].embedding)
  EMBED_HEADERS, EMBED_BODY   optional JSON merged into the embeddings call's headers or body
  LLM_MODEL, JUDGE_MODEL, BATCH_MODEL, EMBED_MODEL, VISION_MODEL   the model of each role (names as the gateway knows them)
  VERIFY_TLS (1 default, 0 = do not check the certificate), CA_BUNDLE (path to the company's CA file; better than 0)

Chat calls use the OpenAI format with tools, as LiteLLM sends it, through a client of our own (chat_client) so that the
address, its query string, the headers and the certificate setting are exactly as set here.
"""
from __future__ import annotations

import json
import os
import threading
import time
from urllib.parse import parse_qsl, urlsplit, urlunsplit

PREFIX = "PROCINTEL_GATEWAY_"
ROLES = ("LLM", "JUDGE", "BATCH", "EMBED", "VISION")
REASONING = {"o3", "o3-mini", "o4-mini", "gpt-5", "gpt-5-mini"}   # take no temperature (LiteLLM drops it, drop_params)
_lock = threading.Lock()
_token: dict = {"value": None, "expires": 0.0, "key": None}
_http: dict = {}


def _get(name: str) -> str:
    return (os.environ.get(PREFIX + name) or "").strip()


def mode() -> str:
    return "gateway" if (os.environ.get("PROCINTEL_MODEL_SOURCE") or "").strip().lower() == "gateway" else "custom"


def active() -> bool:
    return mode() == "gateway"


def role_model(role: str) -> str | None:
    """The gateway model of a role (LLM, JUDGE, BATCH, EMBED, VISION), or None when .env names none."""
    return _get(f"{role}_MODEL") or None


def uses_login() -> bool:
    return not _get("TOKEN")


def missing() -> list[str]:
    """The names (not values) of the settings gateway mode needs that .env does not set yet."""
    need = ["CHAT_URL"]
    if uses_login():
        need += ["TENANT_ID", "CLIENT_ID", "CLIENT_SECRET", "SCOPE"]
    if not role_model("LLM"):
        need.append("LLM_MODEL")
    if role_model("EMBED") and not _get("EMBED_URL"):
        need.append("EMBED_URL")
    return [PREFIX + n for n in need if not _get(n)]


def status_text() -> str:
    """One line for the admin page; never a value."""
    gone = missing()
    if gone:
        return "not ready: .env is missing " + ", ".join(gone)
    roles = [r.lower() for r in ROLES if role_model(r)]
    return "ready: .env sets the login and the models for " + ", ".join(roles)


def _verify() -> bool | str:
    ca = _get("CA_BUNDLE")
    if ca:
        return ca
    return _get("VERIFY_TLS").lower() not in ("0", "false", "no", "off")


def token() -> str:
    """The bearer token: the fixed one, or one from the Azure AD login, renewed five minutes before it expires."""
    fixed = _get("TOKEN")
    if fixed:
        return fixed
    key = (_get("TENANT_ID"), _get("CLIENT_ID"), _get("SCOPE"))
    with _lock:
        if _token["value"] and _token["key"] == key and time.time() < _token["expires"] - 300:
            return _token["value"]
        for n in ("TENANT_ID", "CLIENT_ID", "CLIENT_SECRET", "SCOPE"):
            if not _get(n):
                raise RuntimeError(f"{PREFIX}{n} is not set in .env")
        from azure.identity import ClientSecretCredential   # lazily: only gateway mode needs it
        cred = ClientSecretCredential(tenant_id=_get("TENANT_ID"), client_id=_get("CLIENT_ID"),
                                      client_secret=_get("CLIENT_SECRET"), connection_verify=_verify())
        t = cred.get_token(_get("SCOPE"))
        _token.update(value=t.token, expires=float(t.expires_on), key=key)
        return t.token


def _json_env(name: str) -> dict:
    raw = _get(name)
    if not raw:
        return {}
    try:
        v = json.loads(raw)
    except ValueError as e:
        raise RuntimeError(f"{PREFIX}{name} is not valid JSON: {e}") from e
    if not isinstance(v, dict):
        raise RuntimeError(f"{PREFIX}{name} must be a JSON object")
    return v


def headers(extra_name: str | None = None) -> dict[str, str]:
    """Headers for a gateway call, without Authorization (the client adds it from token())."""
    h = {str(k): str(v) for k, v in _json_env("HEADERS").items()}
    if _get("SUBSCRIPTION_KEY"):
        h["Ocp-Apim-Subscription-Key"] = _get("SUBSCRIPTION_KEY")
    if extra_name:
        h.update({str(k): str(v) for k, v in _json_env(extra_name).items()})
    return h


def http():
    """One shared httpx client per certificate setting (a streamed reply needs the client to outlive the call)."""
    import httpx
    v = _verify()
    with _lock:
        if v not in _http:
            _http[v] = httpx.Client(verify=v, timeout=httpx.Timeout(300.0, connect=15.0))
        return _http[v]


def _split_chat_url(model: str) -> tuple[str, dict[str, str]]:
    """(address up to but not including /chat/completions, its query string) for a model."""
    url = _get("CHAT_URL")
    if not url:
        raise RuntimeError(f"{PREFIX}CHAT_URL is not set in .env")
    u = urlsplit(url.replace("{model}", model))
    path = u.path.rstrip("/")
    if not path.endswith("/chat/completions"):
        raise RuntimeError(f"{PREFIX}CHAT_URL must end with /chat/completions (before any ?query)")
    return urlunsplit((u.scheme, u.netloc, path[: -len("/chat/completions")], "", "")), dict(parse_qsl(u.query))


def chat_client(model: str):
    """An OpenAI client aimed at the gateway's chat route for this model; pass it to litellm as client=."""
    import openai
    base, query = _split_chat_url(model)
    return openai.OpenAI(api_key=token(), base_url=base, default_query=query or None, default_headers=headers() or None,
                         http_client=http(), max_retries=2), base


def chat_json(body: dict, model: str) -> dict:
    """One chat call made directly (the vision call): the OpenAI-format answer as a dict. Raises on a server error."""
    base, query = _split_chat_url(model)
    r = http().post(base + "/chat/completions", params=query or None, json=body,
                    headers={"Authorization": f"Bearer {token()}", "Content-Type": "application/json", **headers()})
    r.raise_for_status()
    return r.json()


def _embed_one(url: str, body: dict, hdrs: dict) -> dict:
    r = http().post(url, json=body, headers=hdrs)
    if r.status_code >= 400:
        raise RuntimeError(f"embeddings route answered {r.status_code}: {r.text[:200]}")
    return r.json()


def _gemini_vector(answer: dict) -> list[float]:
    for get in (lambda a: a["embedding"]["values"], lambda a: a["embeddings"][0]["values"], lambda a: a["data"][0]["embedding"]):
        try:
            return [float(x) for x in get(answer)]
        except (KeyError, IndexError, TypeError):
            continue
    raise RuntimeError("embeddings answer has no vector (looked in embedding.values, embeddings[0].values, data[0].embedding)")


def embed(texts: list[str], model: str, dim: int | None = None) -> list[list[float]]:
    """One vector per text from the gateway's embeddings route."""
    url = _get("EMBED_URL").replace("{model}", model)
    if not url:
        raise RuntimeError(f"{PREFIX}EMBED_URL is not set in .env")
    hdrs = {"Authorization": f"Bearer {token()}", "Content-Type": "application/json", **headers("EMBED_HEADERS")}
    extra = _json_env("EMBED_BODY")
    if (_get("EMBED_FORMAT") or "openai").lower() == "gemini":
        out = []
        for t in texts:
            body = {"model": model, "content": {"parts": [{"text": t}]}, **({"outputDimensionality": dim} if dim else {}), **extra}
            out.append(_gemini_vector(_embed_one(url, body, hdrs)))
        return out
    answer = _embed_one(url, {"model": model, "input": texts, **extra}, hdrs)
    return [d["embedding"] for d in sorted(answer["data"], key=lambda d: d.get("index", 0))]
