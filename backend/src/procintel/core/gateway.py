"""The company AI gateway: settings from the environment (backend/.env) only, and chat calls in the OpenAI format.

The chat (procintel.chat) uses it. `python -m procintel.core.gateway` checks the settings and sends one test request
(`python run.py up --gateway` does that).

Settings, all PROCINTEL_GATEWAY_* (see backend/.env.company.example). Values are never printed.
"""
from __future__ import annotations

import json
import os
import sys
from typing import Iterator

import httpx

PREFIX = "PROCINTEL_GATEWAY_"
LOGIN_URL = "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"


class GatewayError(RuntimeError):
    pass


class GatewayBusy(GatewayError):
    """The gateway took too many requests or tokens in the last minute. `wait` is how many seconds it asks for."""

    def __init__(self, message: str, wait: float):
        super().__init__(message)
        self.wait = wait


def _wait(answer: httpx.Response) -> float:
    try:
        return max(0.0, float(answer.headers.get("retry-after", "")))
    except ValueError:      # none given, or a date
        return 60.0


def _get(name: str) -> str:
    return (os.environ.get(PREFIX + name) or "").strip()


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


def _request(messages: list[dict], tools: list[dict] | None) -> tuple[str, dict]:
    if gone := missing():
        raise GatewayError("not set up: " + ", ".join(gone) + " empty")
    body = {"model": _get("LLM_MODEL"), "messages": messages, **({"tools": tools} if tools else {})}
    return _get("CHAT_URL").replace("{model}", _get("LLM_MODEL")), body


def _check(answer: httpx.Response) -> None:
    if answer.status_code == 429:
        raise GatewayBusy(f"the gateway is busy: {answer.text[:300]}", _wait(answer))
    if answer.status_code != 200:
        raise GatewayError(f"the gateway answered {answer.status_code}: {answer.text[:200]}")


def _message(answer: httpx.Response) -> dict:
    message = answer.json()["choices"][0]["message"]
    if not isinstance(message, dict):
        raise TypeError
    return message


def complete(messages: list[dict], tools: list[dict] | None = None, client: httpx.Client | None = None) -> dict:
    """The model's next message, in the OpenAI format. With tools, it may carry `tool_calls` in place of text."""
    url, body = _request(messages, tools)
    own = client is None
    try:
        client = client or httpx.Client(verify=_verify(), timeout=httpx.Timeout(120.0, connect=15.0))
        answer = client.post(url, json=body, headers={**_headers(), "Authorization": f"Bearer {_token(client)}"})
        _check(answer)
        return _message(answer)
    except (httpx.HTTPError, OSError) as e:    # OSError: a CA file that is not there
        raise GatewayError(f"could not reach the gateway ({type(e).__name__})") from None
    except (ValueError, KeyError, IndexError, TypeError):
        raise GatewayError("the answer was not in the OpenAI chat format") from None
    finally:
        if own and client:
            client.close()


def stream(messages: list[dict], tools: list[dict] | None = None, client: httpx.Client | None = None) -> Iterator[tuple[str, object]]:
    """The same message as it is written: ("text", piece) for each piece, then ("message", the whole message).

    With PROCINTEL_GATEWAY_STREAM=off, or from a gateway that answers in one go, there is only the message."""
    if _get("STREAM").lower() in ("0", "false", "no", "off"):
        yield "message", complete(messages, tools, client)
        return
    url, body = _request(messages, tools)
    own = client is None
    text, calls = "", {}
    try:
        client = client or httpx.Client(verify=_verify(), timeout=httpx.Timeout(120.0, connect=15.0))
        with client.stream("POST", url, json={**body, "stream": True},
                           headers={**_headers(), "Authorization": f"Bearer {_token(client)}"}) as answer:
            if answer.status_code != 200 or "event-stream" not in answer.headers.get("content-type", ""):
                answer.read()
                _check(answer)
                yield "message", _message(answer)
                return
            finished = False
            for line in answer.iter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    finished = True
                    break
                chunk = json.loads(data)
                if chunk.get("error"):
                    raise GatewayError(f"the gateway stopped: {str(chunk['error'])[:200]}")
                for choice in chunk.get("choices") or []:
                    finished = finished or bool(choice.get("finish_reason"))
                    delta = choice.get("delta") or {}
                    for piece in delta.get("tool_calls") or []:
                        call = calls.setdefault(piece.get("index", len(calls)), {"id": None, "type": "function", "function": {"name": "", "arguments": ""}})
                        call["id"] = piece.get("id") or call["id"]
                        for key, value in (piece.get("function") or {}).items():
                            if key in call["function"] and isinstance(value, str):
                                call["function"][key] += value
                    if delta.get("content"):
                        text += delta["content"]
                        yield "text", delta["content"]
        if not finished:
            raise GatewayError("the answer stopped before it was finished")
        yield "message", {"role": "assistant", "content": text or None, **({"tool_calls": [calls[i] for i in sorted(calls)]} if calls else {})}
    except (httpx.HTTPError, OSError) as e:
        raise GatewayError(f"could not reach the gateway ({type(e).__name__})") from None
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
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
