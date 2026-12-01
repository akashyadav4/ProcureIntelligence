"""Sign-in with a Microsoft Entra ID (or any OpenID Connect) access token, as a bearer token.

A front end that signs the user in with Microsoft (MSAL) calls the API with `Authorization: Bearer <access token>`. The API checks the token and
maps it to a planner or an admin; no password is involved. It works beside the local accounts and the shared token: a bearer value that looks like a
JWT is tried here, anything else is not.

Settings (all unset: this is off):
  PROCINTEL_OIDC_ISSUER        the token issuer, e.g. https://login.microsoftonline.com/<tenant-id>/v2.0  (the token's `iss` must equal it)
  PROCINTEL_OIDC_AUDIENCE      the API's application id or URI the token was issued for (the token's `aud`)
  PROCINTEL_OIDC_JWKS_URL      the public keys; default: the `jwks_uri` of <issuer>/.well-known/openid-configuration
  PROCINTEL_OIDC_ROLE_CLAIM    the claim that holds roles or groups (default `roles`: Entra app roles; `groups`: group object ids)
  PROCINTEL_OIDC_ADMIN_VALUES    comma-separated values that make an admin (default `PRISM.Admin`)
  PROCINTEL_OIDC_PLANNER_VALUES  comma-separated values that make a planner (default `PRISM.Planner`)
  PROCINTEL_OIDC_USERNAME_CLAIM  the claim used as the username (default `preferred_username`, then `upn`, `email`, `oid`)

A token is accepted only when its signature checks against the issuer's keys (RS256 only), it has not expired, and its issuer and audience match.
A valid token with none of the configured role values is refused: signing in with Microsoft is not by itself permission to use PRISM.
The keys are cached for an hour and fetched again once when a token names a key id we do not have (the issuer rotated keys).
"""
from __future__ import annotations

import os
import threading
import time

import jwt
import requests
from jwt.algorithms import RSAAlgorithm

KEY_TTL = 3600
REFETCH_GAP = 30          # an unknown key id triggers at most one fetch per this many seconds
ALGORITHMS = ["RS256"]
LEEWAY = 60               # seconds of clock difference tolerated on exp and nbf

_lock = threading.Lock()
_keys: dict[str, object] = {}
_fetched_at = 0.0


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def enabled() -> bool:
    return bool(_env("PROCINTEL_OIDC_ISSUER") and _env("PROCINTEL_OIDC_AUDIENCE"))


def looks_like_jwt(value: str) -> bool:
    parts = value.split(".")
    return len(parts) == 3 and all(parts) and value.startswith("eyJ")


def jwks_url() -> str:
    if url := _env("PROCINTEL_OIDC_JWKS_URL"):
        return url
    issuer = _env("PROCINTEL_OIDC_ISSUER").rstrip("/")
    return requests.get(f"{issuer}/.well-known/openid-configuration", timeout=5).json()["jwks_uri"]


def _fetch() -> None:
    global _fetched_at
    doc = requests.get(jwks_url(), timeout=5).json()
    _keys.clear()
    for k in doc.get("keys", []):
        if k.get("kty") == "RSA" and k.get("kid") and k.get("use", "sig") == "sig":
            _keys[k["kid"]] = RSAAlgorithm.from_jwk(k)
    _fetched_at = time.monotonic()


def _key(kid: str):
    with _lock:
        now = time.monotonic()
        if (not _keys or now - _fetched_at > KEY_TTL) or (kid not in _keys and now - _fetched_at > REFETCH_GAP):
            _fetch()
        return _keys.get(kid)


def _values(name: str, default: str) -> set[str]:
    return {v.strip() for v in _env(name, default).split(",") if v.strip()}


def role_of(claims: dict) -> str | None:
    """admin or planner from the configured claim; None when the token carries neither."""
    held = claims.get(_env("PROCINTEL_OIDC_ROLE_CLAIM", "roles")) or []
    held = {held} if isinstance(held, str) else set(map(str, held))
    if held & _values("PROCINTEL_OIDC_ADMIN_VALUES", "PRISM.Admin"):
        return "admin"
    if held & _values("PROCINTEL_OIDC_PLANNER_VALUES", "PRISM.Planner"):
        return "planner"
    return None


def user_from_token(token: str) -> dict | None:
    """{"username", "role"} for a valid token that carries a role, else None. Never raises for a bad token (it is just not accepted)."""
    if not enabled() or not looks_like_jwt(token):
        return None
    try:
        header = jwt.get_unverified_header(token)
        if header.get("alg") not in ALGORITHMS or not header.get("kid"):
            return None
        key = _key(header["kid"])
        if key is None:
            return None
        claims = jwt.decode(token, key, algorithms=ALGORITHMS, audience=_env("PROCINTEL_OIDC_AUDIENCE"),
                            issuer=_env("PROCINTEL_OIDC_ISSUER"), leeway=LEEWAY,
                            options={"require": ["exp", "iss", "aud"]})
    except (jwt.PyJWTError, requests.RequestException, KeyError, ValueError):
        return None
    role = role_of(claims)
    if role is None:
        return None
    name = next((str(claims[c]) for c in (_env("PROCINTEL_OIDC_USERNAME_CLAIM", "preferred_username"), "upn", "email", "oid") if claims.get(c)), None)
    return {"username": name or "oidc-user", "role": role}


def clear_keys() -> None:
    """Forget the cached keys (tests)."""
    global _fetched_at
    with _lock:
        _keys.clear()
        _fetched_at = 0.0
