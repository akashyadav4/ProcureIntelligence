"""The company gateway (procintel.core.gateway) against a fake gateway on this machine: what is sent (address, query
string, headers, body) and what is read back, for chat (also streamed and with tools), embeddings, vision, the login."""
import http.server
import json
import threading

import pytest

from procintel.api import config
from procintel.core import embed, gateway, llm

SEEN: list[dict] = []
CHAT = {"id": "1", "object": "chat.completion", "created": 0, "model": "m", "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
        "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "hello from the gateway"}}]}


class Fake(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))))
        SEEN.append({"path": self.path, "body": body, "auth": self.headers.get("authorization"),
                     "sub": self.headers.get("ocp-apim-subscription-key"), "team": self.headers.get("x-team-name")})
        if "/embeddings" in self.path:
            texts = body.get("input") or [body["content"]["parts"][0]["text"]]
            out = ({"data": [{"index": i, "embedding": [1.0, 2.0, 2.0, 0.0]} for i in range(len(texts))]} if "input" in body
                   else {"embedding": {"values": [3.0, 4.0, 0.0, 0.0]}})
            return self._send(out)
        if body.get("stream"):
            chunks = [{"id": "1", "object": "chat.completion.chunk", "created": 0, "model": "m",
                       "choices": [{"index": 0, "delta": {"role": "assistant", "content": w}, "finish_reason": None}]} for w in ("a", "b")]
            data = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.end_headers()
            return self.wfile.write(data.encode())
        if body.get("tools"):
            call = {"id": "c1", "type": "function", "function": {"name": "lookup", "arguments": "{\"q\": \"x\"}"}}
            return self._send({**CHAT, "choices": [{"index": 0, "finish_reason": "tool_calls",
                                                    "message": {"role": "assistant", "content": None, "tool_calls": [call]}}]})
        self._send(CHAT)

    def _send(self, obj):
        out = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def log_message(self, *a):
        pass


@pytest.fixture
def gw(monkeypatch):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fake)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    host = f"http://127.0.0.1:{server.server_port}"
    SEEN.clear()
    for k, v in {"PROCINTEL_MODEL_SOURCE": "gateway", "PROCINTEL_GATEWAY_TOKEN": "TOK", "PROCINTEL_GATEWAY_SUBSCRIPTION_KEY": "SUB",
                 "PROCINTEL_GATEWAY_CHAT_URL": host + "/conv/v2/openai/deployments/{model}/chat/completions?api-version=2024-12-01-preview",
                 "PROCINTEL_GATEWAY_EMBED_URL": host + "/conv/embeddings", "PROCINTEL_GATEWAY_LLM_MODEL": "o4-mini",
                 "PROCINTEL_GATEWAY_EMBED_MODEL": "emb-1", "PROCINTEL_EMBED_DIM": "4"}.items():
        monkeypatch.setenv(k, v)
    for k in ("PROCINTEL_LLM_MODEL", "PROCINTEL_LLM_API_BASE", "PROCINTEL_LLM_API_KEY", "PROCINTEL_BATCH_MODEL", "PROCINTEL_JUDGE_MODEL",
              "PROCINTEL_GATEWAY_HEADERS", "PROCINTEL_GATEWAY_EMBED_FORMAT"):
        monkeypatch.delenv(k, raising=False)
    yield host
    server.shutdown()


def test_chat_goes_to_the_gateway_with_its_address_query_and_headers(gw):
    assert llm.available() and llm.model_name() == "o4-mini"
    assert llm.complete("sys", "hi", max_tokens=50) == "hello from the gateway"
    got = SEEN[-1]
    assert got["path"] == "/conv/v2/openai/deployments/o4-mini/chat/completions?api-version=2024-12-01-preview"
    assert got["auth"] == "Bearer TOK" and got["sub"] == "SUB"
    assert got["body"]["max_completion_tokens"] == 50 and "temperature" not in got["body"]   # a reasoning model


def test_a_plain_model_keeps_its_temperature(gw, monkeypatch):
    monkeypatch.setenv("PROCINTEL_GATEWAY_LLM_MODEL", "gpt-4.1-mini")
    llm.complete("s", "u", temperature=0.2)
    assert SEEN[-1]["path"].startswith("/conv/v2/openai/deployments/gpt-4.1-mini/") and SEEN[-1]["body"]["temperature"] == 0.2


def test_streaming_and_tools_work_in_the_openai_format(gw):
    assert "".join(llm.stream("s", "u")) == "ab"
    msg = llm.chat([{"role": "user", "content": "find x"}], tools=[{"type": "function", "function": {"name": "lookup", "parameters": {"type": "object"}}}])
    assert msg.tool_calls[0].function.name == "lookup"
    assert llm.supports_tools()


def test_extra_headers_and_roles(gw, monkeypatch):
    monkeypatch.setenv("PROCINTEL_GATEWAY_HEADERS", '{"x-team-name": "team-a"}')
    monkeypatch.setenv("PROCINTEL_GATEWAY_JUDGE_MODEL", "gpt-4.1")
    assert not llm.available(llm.BATCH) and llm.model_name(llm.JUDGE) == "gpt-4.1"
    llm.complete("s", "u", prefix=llm.JUDGE)
    assert SEEN[-1]["team"] == "team-a" and "/deployments/gpt-4.1/" in SEEN[-1]["path"]
    with llm.use_batch():   # no batch model: the answer model
        assert llm.model_name() == "o4-mini" and not llm.batch_dedicated()
    monkeypatch.setenv("PROCINTEL_GATEWAY_BATCH_MODEL", "gpt-4.1-mini")
    with llm.use_batch():
        assert llm.model_name() == "gpt-4.1-mini" and llm.batch_dedicated()


def test_the_admin_page_settings_are_ignored_in_gateway_mode(gw, monkeypatch):
    monkeypatch.setenv("PROCINTEL_LLM_MODEL", "anthropic/claude-x")
    monkeypatch.setenv("PROCINTEL_LLM_API_BASE", "http://elsewhere/v1")
    assert llm.model_name() == "o4-mini"
    llm.complete("s", "u")
    assert SEEN[-1]["path"].startswith("/conv/")            # nothing went to the custom endpoint
    monkeypatch.setenv("PROCINTEL_MODEL_SOURCE", "custom")  # the flip back
    assert llm.model_name() == "anthropic/claude-x"


def test_embeddings_openai_and_gemini_formats(gw, monkeypatch):
    v = embed.embed(["a", "b"])
    assert v.shape == (2, 4) and abs(float((v[0] ** 2).sum()) - 1) < 1e-6
    assert SEEN[-1]["body"]["input"] == ["a", "b"] and SEEN[-1]["auth"] == "Bearer TOK"
    monkeypatch.setenv("PROCINTEL_GATEWAY_EMBED_FORMAT", "gemini")
    v = embed.embed(["a"])
    assert abs(float(v[0][0]) - 0.6) < 1e-6 and SEEN[-1]["body"]["outputDimensionality"] == 4


def test_status_names_what_is_missing_and_never_a_value(gw, monkeypatch):
    assert gateway.missing() == [] and gateway.status_text().startswith("ready")
    monkeypatch.delenv("PROCINTEL_GATEWAY_TOKEN")
    text = gateway.status_text()
    assert "PROCINTEL_GATEWAY_TENANT_ID" in text and "TOK" not in text and "SUB" not in text


def test_the_login_token_is_kept_until_shortly_before_it_expires(gw, monkeypatch):
    import time
    import azure.identity
    calls = []

    class Cred:
        def __init__(self, **kw):
            calls.append(kw)

        def get_token(self, scope):
            return type("T", (), {"token": f"T{len(calls)}", "expires_on": time.time() + 3600})()
    monkeypatch.setattr(azure.identity, "ClientSecretCredential", Cred)
    monkeypatch.delenv("PROCINTEL_GATEWAY_TOKEN")
    for k, v in {"TENANT_ID": "t", "CLIENT_ID": "c", "CLIENT_SECRET": "s", "SCOPE": "api://x/.default"}.items():
        monkeypatch.setenv("PROCINTEL_GATEWAY_" + k, v)
    gateway._token.update(value=None, expires=0.0, key=None)
    assert gateway.token() == "T1" and gateway.token() == "T1" and len(calls) == 1
    gateway._token["expires"] = time.time() + 100       # inside the five-minute margin: fetched again
    assert gateway.token() == "T2"


def test_the_switch_refuses_a_gateway_that_is_not_set_up(monkeypatch):
    monkeypatch.delenv("PROCINTEL_GATEWAY_CHAT_URL", raising=False)
    with pytest.raises(ValueError, match="not ready"):
        config._source_guard("gateway")
    with pytest.raises(ValueError, match="custom or gateway"):
        config._source_guard("other")
    config._source_guard("custom")
