"""Sign-in with an Entra ID (OpenID Connect) access token as a bearer token (procintel.auth.oidc): signature, issuer, audience, expiry and roles."""
from __future__ import annotations

import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from jwt.algorithms import RSAAlgorithm

from procintel.auth import oidc, service

ISSUER = "https://login.microsoftonline.com/tenant-1/v2.0"
AUDIENCE = "api://prism"


def make_key():
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return private


@pytest.fixture
def idp(monkeypatch, tmp_path):
    """An issuer with one signing key, whose JWKS the code fetches through a stub."""
    from procintel.core import paths
    monkeypatch.setattr(paths, "DATA_DIR", tmp_path)
    monkeypatch.setattr(paths, "AUTH_DB", tmp_path / "auth.duckdb")
    monkeypatch.setenv("PROCINTEL_AUTH", "local")
    monkeypatch.setenv("PROCINTEL_OIDC_ISSUER", ISSUER)
    monkeypatch.setenv("PROCINTEL_OIDC_AUDIENCE", AUDIENCE)
    monkeypatch.setenv("PROCINTEL_OIDC_JWKS_URL", "https://keys.example/jwks")
    keys = {"k1": make_key()}
    fetches = []

    def jwks(url, timeout=0):
        fetches.append(url)
        out = []
        for kid, pk in keys.items():
            jwk = RSAAlgorithm.to_jwk(pk.public_key(), as_dict=True)
            out.append({**jwk, "kid": kid, "use": "sig"})
        return type("R", (), {"json": lambda self: {"keys": out}})()

    monkeypatch.setattr(oidc.requests, "get", jwks)
    oidc.clear_keys()

    def token(kid="k1", signer=None, **claims):
        base = {"iss": ISSUER, "aud": AUDIENCE, "exp": int(time.time()) + 600, "preferred_username": "ana@bank.org", "roles": ["PRISM.Planner"]}
        return jwt.encode({**base, **claims}, signer or keys[kid], algorithm="RS256", headers={"kid": kid})
    return type("Idp", (), {"token": staticmethod(token), "keys": keys, "fetches": fetches})()


def test_a_valid_token_with_a_planner_or_admin_role_is_accepted(idp):
    assert oidc.user_from_token(idp.token()) == {"username": "ana@bank.org", "role": "planner"}
    assert oidc.user_from_token(idp.token(roles=["PRISM.Admin", "Other"]))["role"] == "admin"        # admin wins when both are held
    assert oidc.user_from_token(idp.token(preferred_username=None, upn="a@b.org"))["username"] == "a@b.org"


@pytest.mark.parametrize("change", [
    {"aud": "api://someone-else"}, {"iss": "https://evil.example/v2.0"}, {"exp": int(time.time()) - 3600},
    {"roles": []}, {"roles": ["Reader"]}, {"roles": None}])
def test_a_token_for_another_audience_issuer_expired_or_without_a_role_is_refused(idp, change):
    assert oidc.user_from_token(idp.token(**change)) is None


def test_a_forged_signature_an_unknown_key_and_none_algorithm_are_refused(idp, monkeypatch):
    assert oidc.user_from_token(idp.token(signer=make_key())) is None                              # signed by someone else, claims our kid
    idp.keys["k2"] = make_key()
    assert oidc.user_from_token(idp.token(kid="k2")) is None                                        # a new key right after a fetch: refused until the gap passes
    monkeypatch.setattr(oidc, "REFETCH_GAP", 0)
    assert oidc.user_from_token(idp.token(kid="k2")) is not None                                    # then the rotated key is fetched once and accepted
    monkeypatch.setattr(oidc, "REFETCH_GAP", 30)
    unsigned = jwt.encode({"iss": ISSUER, "aud": AUDIENCE, "exp": int(time.time()) + 60, "roles": ["PRISM.Admin"]}, key=None, algorithm="none", headers={"kid": "k1"})
    assert oidc.user_from_token(unsigned) is None
    hs = jwt.encode({"iss": ISSUER, "aud": AUDIENCE, "exp": int(time.time()) + 60, "roles": ["PRISM.Admin"]}, "secret" * 8, algorithm="HS256", headers={"kid": "k1"})
    assert oidc.user_from_token(hs) is None                                                          # only RS256 is accepted


def test_keys_are_cached_and_an_unknown_key_id_does_not_refetch_on_every_request(idp, monkeypatch):
    assert oidc.user_from_token(idp.token()) and oidc.user_from_token(idp.token())
    assert len(idp.fetches) == 1
    bogus = idp.token(kid="k1")
    for _ in range(3):
        oidc.user_from_token(bogus.replace(bogus.split(".")[0], jwt.utils.base64url_encode(b'{"alg":"RS256","kid":"nope"}').decode()))
    assert len(idp.fetches) <= 2                                                                     # at most one refetch inside the gap


def test_it_is_off_without_settings_and_ignores_values_that_are_not_jwts(idp, monkeypatch):
    assert oidc.user_from_token("a-shared-token-that-is-not-a-jwt") is None
    monkeypatch.delenv("PROCINTEL_OIDC_ISSUER")
    assert oidc.enabled() is False and oidc.user_from_token(idp.token()) is None


def test_the_api_accepts_the_token_as_a_bearer_and_the_role_decides_what_it_may_do(idp):
    from procintel.api.app import create_app
    c = TestClient(create_app())
    planner, admin = idp.token(), idp.token(roles=["PRISM.Admin"], preferred_username="root@bank.org")
    me = c.get("/v1/auth/me", headers={"Authorization": f"Bearer {planner}"})
    assert me.status_code == 200 and me.json()["username"] == "ana@bank.org" and me.json()["role"] == "planner"
    assert c.get("/v1/auth/users", headers={"Authorization": f"Bearer {planner}"}).status_code == 403   # a planner is not an admin
    assert c.get("/v1/auth/users", headers={"Authorization": f"Bearer {admin}"}).status_code == 200
    assert c.get("/v1/auth/me", headers={"Authorization": f"Bearer {idp.token(aud='x')}"}).status_code == 401
    assert c.get("/v1/auth/me").status_code == 401


def test_the_shared_token_still_wins_and_acts_as_a_planner(idp, monkeypatch):
    monkeypatch.setenv("PROCINTEL_API_TOKEN", "s" * 32)
    from procintel.api.app import create_app
    r = TestClient(create_app()).get("/v1/auth/me", headers={"Authorization": "Bearer " + "s" * 32})
    assert r.json()["username"] == "api-token"
