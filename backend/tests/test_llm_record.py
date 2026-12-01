"""llm.record(): what the model was given and wrote is kept while recording, for complete() and stream(), and the
calls themselves are unchanged."""
from types import SimpleNamespace

import litellm

from procintel.core import llm


def _reply(text: str, finish: str = "stop"):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=text), finish_reason=finish)])


def _stream(pieces: list[str]):
    for p in pieces:
        yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=p), finish_reason=None)])


def _model(monkeypatch):
    for k in ("MODEL", "API_BASE", "API_KEY", "EXTRA_BODY"):
        monkeypatch.delenv(f"PROCINTEL_LLM_{k}", raising=False)
    monkeypatch.setenv("PROCINTEL_LLM_MODEL", "openai/test-model")
    monkeypatch.setenv("PROCINTEL_LLM_API_BASE", "http://127.0.0.1:9/v1")


def test_complete_is_recorded_only_inside_the_block(monkeypatch):
    _model(monkeypatch)
    monkeypatch.setattr(litellm, "completion", lambda **kw: _reply("an answer"))
    with llm.record() as calls:
        assert llm.complete("the system", "the user", max_tokens=50) == "an answer"
    llm.complete("not recorded", "x")
    assert len(calls) == 1
    c = calls[0]
    assert (c["model"], c["system"], c["user"], c["reply"], c["max_tokens"]) == \
        ("openai/test-model", "the system", "the user", "an answer", 50)


def test_stream_is_recorded_whole(monkeypatch):
    _model(monkeypatch)
    monkeypatch.setattr(litellm, "completion", lambda stream=False, **kw: _stream(["one ", "two"]))
    with llm.record() as calls:
        assert "".join(llm.stream("s", "u")) == "one two"
    assert [c["reply"] for c in calls] == ["one two"]
