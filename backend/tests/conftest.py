import pytest

from procintel.core import paths


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    """No test reads or writes backend/data; sign-in is off unless a test turns it on."""
    monkeypatch.setattr(paths, "DATA_DIR", tmp_path)
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "prism.duckdb")
    monkeypatch.setattr(paths, "AUTH_DB", tmp_path / "auth.duckdb")
    monkeypatch.setattr(paths, "OPS_DB", tmp_path / "ops.duckdb")
    monkeypatch.setattr(paths, "APP_DB", tmp_path / "app.duckdb")
    monkeypatch.setenv("PROCINTEL_AUTH", "off")
    monkeypatch.delenv("PROCINTEL_API_TOKEN", raising=False)
