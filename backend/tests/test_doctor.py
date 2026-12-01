"""The config doctor (procintel.core.doctor): what each hosting profile must have, checked from the settings alone (offline)."""
from __future__ import annotations

import json
import os

import pytest

from procintel.core import doctor, paths


@pytest.fixture(autouse=True)
def clean_env(monkeypatch, tmp_path):
    for k in [k for k in os.environ if k.startswith(("PROCINTEL_", "AWS_"))]:
        monkeypatch.delenv(k)
    monkeypatch.setattr(paths, "DATA_DIR", tmp_path)
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "procintel.duckdb")
    monkeypatch.setattr(paths, "AUTH_DB", tmp_path / "auth.duckdb")


def by_name(profile):
    return {c.name: c for c in doctor.run(profile, offline=True)}


def test_a_local_setup_with_no_models_has_no_failures_only_hints():
    got = by_name("local")
    assert [c.name for c in got.values() if c.status == doctor.FAIL] == []
    assert got["answer model"].status == doctor.WARN and got["database"].status == doctor.OK


def test_a_hosted_azure_profile_with_nothing_set_fails_on_each_thing_that_would_break_at_scale():
    got = by_name("azure")
    failing = {n for n, c in got.items() if c.status == doctor.FAIL}
    assert {"database engine", "vector store", "answer model", "background jobs"} <= failing
    assert got["database engine"].hint.startswith("set PROCINTEL_DB_URL")
    assert got["files"].status == doctor.WARN and got["public docs"].status == doctor.WARN


def test_a_complete_azure_profile_passes_offline(monkeypatch):
    for k, v in {"PROCINTEL_DB_URL": "postgresql://app:secret@pg.postgres.database.azure.com:5432/procintel?sslmode=require",
                 "PROCINTEL_VECTOR_URL": "https://qdrant.internal:6333", "PROCINTEL_BLOB_URL": "s3://procintel/prod",
                 "PROCINTEL_JOBS": "external", "PROCINTEL_DOCS": "off", "PROCINTEL_LLM_MODEL": "azure/gpt-prod",
                 "PROCINTEL_LLM_API_BASE": "https://foundry.example/openai/v1", "PROCINTEL_LLM_API_KEY": "k" * 20,
                 "PROCINTEL_ADMIN_USER": "admin"}.items():
        monkeypatch.setenv(k, v)
    got = by_name("azure")
    assert [n for n, c in got.items() if c.status == doctor.FAIL] == []
    assert got["database"].status == doctor.SKIP                                          # not tested offline
    assert "secret" not in got["database"].detail and ":***@" in got["database"].detail  # the password is never printed


def test_a_local_model_address_is_refused_for_azure_but_fine_locally(monkeypatch):
    monkeypatch.setenv("PROCINTEL_LLM_MODEL", "openai/x")
    monkeypatch.setenv("PROCINTEL_LLM_API_BASE", "http://host.docker.internal:8080/v1")
    assert by_name("azure")["answer model"].status == doctor.FAIL and "cannot be reached from Azure" in by_name("azure")["answer model"].detail
    assert by_name("compose")["answer model"].status == doctor.SKIP                       # compose reaches the host


def test_a_hosted_model_without_a_key_fails_and_with_one_passes(monkeypatch):
    monkeypatch.setenv("PROCINTEL_LLM_MODEL", "anthropic/claude-sonnet-5-5")
    assert by_name("local")["answer model"].status == doctor.FAIL and "no API key" in by_name("local")["answer model"].detail
    monkeypatch.setenv("PROCINTEL_LLM_API_KEY", "sk-test")
    assert by_name("local")["answer model"].status == doctor.OK


def test_databricks_settings_are_checked_and_the_token_is_a_variable_name(monkeypatch):
    monkeypatch.setenv("PROCINTEL_DATA_SOURCE", "databricks")
    got = by_name("local")["data source"]
    assert got.status == doctor.FAIL and "PROCINTEL_DATABRICKS_HOST" in got.detail and "PROCINTEL_DATABRICKS_SCHEMA" in got.detail
    monkeypatch.setenv("PROCINTEL_DATABRICKS_HOST", "https://x.cloud.databricks.com")
    monkeypatch.setenv("PROCINTEL_DATABRICKS_SCHEMA", "prism_dev.gold")
    monkeypatch.setenv("PROCINTEL_DATABRICKS_TOKEN", "MY_DBX_TOKEN")                        # the NAME of the variable that holds the token
    assert "MY_DBX_TOKEN" in by_name("local")["data source"].detail                        # still missing: that variable is not set
    monkeypatch.setenv("MY_DBX_TOKEN", "dapi-test")
    assert by_name("local")["data source"].status == doctor.SKIP                           # settings complete; the connection is not tested offline
    monkeypatch.setenv("PROCINTEL_DATA_SOURCE", "oracle")
    assert by_name("local")["data source"].status == doctor.FAIL and "unknown" in by_name("local")["data source"].detail


def test_sign_in_off_and_a_short_token_are_failures_on_a_hosted_profile(monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "off")
    monkeypatch.setenv("PROCINTEL_API_TOKEN", "short")
    got = by_name("azure")
    assert got["sign-in"].status == doctor.FAIL and got["shared token"].status == doctor.FAIL
    assert by_name("local")["sign-in"].status == doctor.WARN                                # allowed for local development


def test_azure_blob_is_accepted_and_an_unsupported_files_url_is_refused_and_the_exit_code_follows_the_failures(monkeypatch, capsys):
    monkeypatch.setenv("PROCINTEL_BLOB_URL", "azure://acct/container")
    assert by_name("local")["files"].status == doctor.SKIP and "Azure Blob" in by_name("local")["files"].detail      # not tested offline
    monkeypatch.setenv("PROCINTEL_BLOB_URL", "ftp://somewhere")
    assert by_name("local")["files"].status == doctor.FAIL and "azure://account/container" in by_name("local")["files"].hint
    assert doctor.main(["--profile", "azure", "--offline", "--json"]) == 1
    out = json.loads(capsys.readouterr().out)
    assert out["ok"] is False and out["profile"] == "azure" and any(c["status"] == "fail" for c in out["checks"])
    monkeypatch.delenv("PROCINTEL_BLOB_URL")
    assert doctor.main(["--profile", "local", "--offline"]) == 0


def test_microsoft_sign_in_is_checked_for_a_half_configuration_and_a_short_metrics_token(monkeypatch):
    assert by_name("local")["Microsoft sign-in"].status == doctor.OK
    monkeypatch.setenv("PROCINTEL_OIDC_ISSUER", "https://login.microsoftonline.com/t/v2.0")
    assert by_name("local")["Microsoft sign-in"].status == doctor.FAIL and "PROCINTEL_OIDC_AUDIENCE" in by_name("local")["Microsoft sign-in"].detail
    monkeypatch.setenv("PROCINTEL_OIDC_AUDIENCE", "api://prism")
    assert by_name("local")["Microsoft sign-in"].status == doctor.SKIP
    monkeypatch.setenv("PROCINTEL_METRICS_TOKEN", "short")
    assert by_name("local")["metrics token"].status == doctor.FAIL
