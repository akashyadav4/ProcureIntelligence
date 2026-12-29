"""The company AI gateway: settings from the environment (backend/.env) only, and chat calls in the OpenAI format.

The chat (procintel.chat) uses it. `python -m procintel.core.gateway` checks the settings and sends one test request
(`python run.py up --gateway` does that).

Settings, all PROCINTEL_GATEWAY_* (see backend/.env.company.example). Values are never printed.
"""
from __future__ import annotations

import json
import os
import sys

import httpx

PREFIX = "PROCINTEL_GATEWAY_"
# For testing: a Groq key alone is enough. A public service, so never for data that is not public.
GROQ = {"CHAT_URL": "https://api.groq.com/openai/v1/chat/completions", "LLM_MODEL": "openai/gpt-oss-120b"}
LOGIN_URL = "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"


class GatewayError(RuntimeError):
    pass


def _set(name: str) -> str:
    return (os.environ.get(PREFIX + name) or "").strip()


def _get(name: str) -> str:
    """The setting; with a Groq key, the Groq address and model stand in for empty ones."""
    return _set(name) or (GROQ.get(name, "") if _set("TOKEN").startswith("gsk_") else "")


def missing() -> list[str]:
    """The names of the settings still empty."""
    need = ["CHAT_URL", "LLM_MODEL"] + ([] if _get("TOKEN") else ["TENANT_ID", "CLIENT_ID", "CLIENT_SECRET", "SCOPE"])
    return [PREFIX + n for n in need if not _get(n)]


def _verify() -> bool | str:
    return _get("CA_BUNDLE") or _get("VERIFY_TLS").lower() not in ("0", "false", "no", "off")


def _headers() -> dict[str, str]:
    raw = _get("HEADERS")
    try:
        extra = json.loads(raw) if raw else {}
        headers = {str(k): str(v) for k, v in extra.items()}
    except (ValueError, AttributeError):
        raise GatewayError(f"{PREFIX}HEADERS is not a JSON object") from None
    if _get("SUBSCRIPTION_KEY"):
        headers["Ocp-Apim-Subscription-Key"] = _get("SUBSCRIPTION_KEY")
    return headers


def _token(client: httpx.Client) -> str:
    """The fixed token, or one from the Azure AD client-credentials login."""
    if _get("TOKEN"):
        return _get("TOKEN")
    answer = client.post(LOGIN_URL.format(tenant=_get("TENANT_ID")), data={
        "grant_type": "client_credentials", "client_id": _get("CLIENT_ID"), "client_secret": _get("CLIENT_SECRET"),
        "scope": _get("SCOPE")})
    if answer.status_code != 200:
        raise GatewayError(f"the Azure login was refused ({answer.status_code})")
    return answer.json()["access_token"]


def complete(messages: list[dict], tools: list[dict] | None = None, client: httpx.Client | None = None) -> dict:
    """The model's next message, in the OpenAI format. With tools, it may carry `tool_calls` in place of text."""
    if gone := missing():
        raise GatewayError("not set up: " + ", ".join(gone) + " empty")
    url = _get("CHAT_URL").replace("{model}", _get("LLM_MODEL"))
    body = {"model": _get("LLM_MODEL"), "messages": messages, **({"tools": tools} if tools else {})}
    own = client is None
    try:
        client = client or httpx.Client(verify=_verify(), timeout=httpx.Timeout(120.0, connect=15.0))
        answer = client.post(url, json=body, headers={**_headers(), "Authorization": f"Bearer {_token(client)}"})
        if answer.status_code != 200:
            raise GatewayError(f"the gateway answered {answer.status_code}: {answer.text[:200]}")
        message = answer.json()["choices"][0]["message"]
        if not isinstance(message, dict):
            raise TypeError
        return message
    except (httpx.HTTPError, OSError) as e:    # OSError: a CA file that is not there
        raise GatewayError(f"could not reach the gateway ({type(e).__name__})") from None
    except (ValueError, KeyError, IndexError, TypeError):
        raise GatewayError("the answer was not in the OpenAI chat format") from None
    finally:
        if own and client:
            client.close()


def chat(messages: list[dict], client: httpx.Client | None = None) -> str:
    """One reply from the gateway's model, as text."""
    return complete(messages, client=client).get("content") or ""


if __name__ == "__main__":
    try:
        chat([{"role": "user", "content": "Reply with the word OK."}])
    except (GatewayError, OSError) as e:   # OSError: a CA file that is not there
        sys.exit(str(e))
    print("the gateway answered")
