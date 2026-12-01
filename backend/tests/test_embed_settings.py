"""The embedding model, its address and size can be set on the Settings page while no passage vectors are stored (a new install),
and afterwards only to what the stored vectors were made with; its key is a model key like the others."""
from __future__ import annotations

import numpy as np
import pytest

from procintel.api import config, model_keys
from procintel.api.routes import settings as routes
from procintel.core import embed


EMBED_ENV = ("PROCINTEL_EMBED_MODEL", "PROCINTEL_EMBED_API_BASE", "PROCINTEL_EMBED_DIM", "PROCINTEL_EMBED_API_KEY")


@pytest.fixture
def env(monkeypatch, tmp_path):
    import os
    before = {n: os.environ.get(n) for n in EMBED_ENV}
    for name in EMBED_ENV:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(config, "SAVED", tmp_path / "config.json")
    yield monkeypatch
    for name, value in before.items():   # config.update writes os.environ directly, which monkeypatch does not track
        if value is None:
            os.environ.pop(name, None)
        else:
            os.environ[name] = value


def stored(monkeypatch, models=(), dims=()):
    monkeypatch.setattr(config, "_stored_vectors", lambda column: set(models if column == "model" else dims))


def test_the_embedding_settings_are_editable_and_apply_at_once_when_no_vectors_are_stored(env):
    stored(env)
    errors = config.update({"embed_model": "openai/embeddinggemma-2", "embed_api_base": "http://127.0.0.1:8081/v1", "embed_dim": 256})
    assert errors == {}
    assert embed.model_name() == "openai/embeddinggemma-2" and embed.dim() == 256 and embed.available()
    listed = {s["key"]: s for s in config.listing()}
    assert all(listed[k]["editable"] for k in ("embed_model", "embed_api_base", "embed_dim"))
    assert config.update({"embed_model": ""}) == {} and not embed.available()     # emptied: keyword search only


def test_stored_vectors_protect_the_model_and_the_size(env):
    stored(env, models={"openai/embeddinggemma-2"}, dims={"256"})
    err = config.update({"embed_model": "openai/other"})
    assert "stored passage vectors were made with model openai/embeddinggemma-2" in err["embed_model"]
    assert "embed_dim" in config.update({"embed_dim": 512}) and "embed_model" in config.update({"embed_model": ""})
    assert config.update({"embed_model": "openai/embeddinggemma-2", "embed_dim": 256}) == {}   # the same value is accepted again after a restart
    assert embed.model_name() == "openai/embeddinggemma-2"
    assert config.update({"embed_api_base": "http://elsewhere/v1"}) == {}     # the address may move: the vectors do not depend on it


def test_the_embedding_key_is_a_model_key(env, tmp_path):
    env.setattr(model_keys, "path", lambda: tmp_path / "model_keys.json")
    env.setattr(model_keys, "_from_env", {})
    model_keys.put("embed", "k" * 20)
    assert model_keys.status()["embed"] == {"set": True, "from": "page"}
    import os
    assert os.environ["PROCINTEL_EMBED_API_KEY"] == "k" * 20
    model_keys.remove("embed")


def test_a_hosted_embedding_model_uses_its_providers_saved_key(env, monkeypatch):
    from procintel.core import provider_keys
    seen = {}
    monkeypatch.setattr(provider_keys, "get", lambda p: "provider-key" if p == "openai" else None)
    import litellm
    monkeypatch.setattr(litellm, "embedding", lambda **kw: seen.update(kw) or type("R", (), {"data": [{"index": 0, "embedding": [1.0] * 300}]})())
    env.setenv("PROCINTEL_EMBED_MODEL", "openai/text-embedding-3-small")
    embed.embed(["x"])
    assert seen["api_key"] == "provider-key" and seen["api_base"] is None
    env.setenv("PROCINTEL_EMBED_API_BASE", "http://127.0.0.1:8081/v1")           # a server of your own ignores the provider key
    embed.embed(["x"])
    assert seen["api_key"] == "local"


def test_the_model_test_embeds_one_sentence_and_hides_the_key(env, monkeypatch):
    assert routes._test_embedding() == {"ok": False, "model": None, "error": "no embedding model is set"}
    env.setenv("PROCINTEL_EMBED_MODEL", "openai/embeddinggemma-2")
    env.setenv("PROCINTEL_EMBED_API_KEY", "secret-key-123")
    monkeypatch.setattr(embed, "embed", lambda texts: np.ones((1, 256), dtype=np.float32))
    ok = routes._test_embedding()
    assert ok["ok"] and ok["reply"] == "a vector of 256 numbers"

    def down(texts):
        raise RuntimeError("401 bad key secret-key-123")
    monkeypatch.setattr(embed, "embed", down)
    bad = routes._test_embedding()
    assert not bad["ok"] and "secret-key-123" not in bad["error"] and "<key>" in bad["error"]


def test_the_size_of_the_first_build_is_a_setting_the_first_build_reads(env, monkeypatch):
    from procintel.core import intake
    from procintel.jobs import store
    monkeypatch.delenv("PROCINTEL_FIRST_BUILD_ICRS", raising=False)
    try:
        assert {s["key"]: s for s in config.listing()}["first_build_reports"]["value"] == intake.FIRST_BUILD_REPORTS
        assert config.update({"first_build_reports": 20}) == {} and config.update({"first_build_reports": 0}) != {}
        queued = []
        monkeypatch.setattr(intake, "is_on", lambda: True)
        monkeypatch.setattr(intake, "build_done", lambda: False)
        monkeypatch.setattr(store, "enqueue", lambda *a, **k: queued.append(a) or "job")
        intake.first_build("admin")
        assert queued[0][2] == {"fetch": True, "n_icrs": 20}
    finally:
        import os
        os.environ.pop("PROCINTEL_FIRST_BUILD_ICRS", None)
