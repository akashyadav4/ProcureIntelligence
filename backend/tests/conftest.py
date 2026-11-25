import os
import tempfile

import pytest

# No test starts the backend's background work (job worker, MCP listener): tests/test_api.py's app is created once per
# module, before the per-test isolation below applies, so its worker would run against the live job queue (seen
# 2026-11-02: it put a running evaluation back to pending). Must be set before procintel.api.background is imported.
os.environ["PROCINTEL_JOBS"] = "0"
# Nor do saved model keys or model profiles: apps created per module start before the per-test fixture below, and their
# startup moves a saved key between files (procintel.api.model_profiles.migrate; seen 2026-11-02 on the live data/).
os.environ["PROCINTEL_KEYS_DIR"] = tempfile.mkdtemp(prefix="procintel-test-keys-")


@pytest.fixture(autouse=True)
def fresh_views_cache():
    """The monitoring views keep finished answers briefly (procintel.monitoring.cache): none may carry over from one test to the next."""
    from procintel.monitoring import cache
    from procintel.projects import published
    cache.clear()
    published.clear()
    yield
    cache.clear()
    published.clear()


@pytest.fixture(autouse=True)
def isolated_keys(tmp_path, monkeypatch):
    monkeypatch.setenv("PROCINTEL_KEYS_DIR", str(tmp_path))


@pytest.fixture(autouse=True)
def isolated_job_queue(tmp_path, monkeypatch):
    """No test writes to the real job queue (data/jobs.duckdb): the feedback endpoint queues a review job."""
    from procintel.jobs import store
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "jobs.duckdb")


@pytest.fixture(autouse=True)
def isolated_accounts(tmp_path, monkeypatch):
    """Sign-in off unless a test turns it on (tests/test_auth.py); accounts never touch data/auth.duckdb."""
    from procintel.core import paths
    monkeypatch.setattr(paths, "AUTH_DB", tmp_path / "auth.duckdb")
    monkeypatch.setenv("PROCINTEL_AUTH", "off")


@pytest.fixture(autouse=True)
def isolated_connector_settings(tmp_path, monkeypatch):
    """Connector settings (procintel.pipeline.connector_config) never touch data/connectors.json."""
    from procintel.core import paths
    monkeypatch.setattr(paths, "CONNECTORS_FILE", tmp_path / "connectors.json")


@pytest.fixture(autouse=True)
def isolated_intake_switch(tmp_path, monkeypatch):
    """The intake switch (procintel.core.intake) never reads or writes data/intake.json: switched off there, every
    test that reads a source would be refused."""
    from procintel.core import paths
    monkeypatch.setattr(paths, "INTAKE_FILE", tmp_path / "intake.json")
