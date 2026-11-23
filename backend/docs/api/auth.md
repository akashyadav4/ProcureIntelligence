# Sign-in and accounts (`/auth`)

How a caller proves who it is, and how admins manage accounts. Overview and conventions: [README](README.md).

Two ways to call the API as a planner:

| | Cookie session | Shared bearer token |
|---|---|---|
| For | a person in a browser (the admin app, a frontend through its own server) | code that cannot hold a cookie: scripts, another team's dev server |
| How | `POST /auth/login`, then send the `procintel_session` cookie | `Authorization: Bearer <token>` on every call |
| Role | the account's own role (planner or admin) | always **planner**, never admin |
| Ends | `POST /auth/logout` or after the session lifetime | the operator removes or changes `PROCINTEL_API_TOKEN` |

## The shared bearer token

Set `PROCINTEL_API_TOKEN` (at least 24 characters; a shorter value is ignored) in the backend's environment. Anyone who
sends it as `Authorization: Bearer <token>` is treated as the planner account `api-token`:

```
curl -H "Authorization: Bearer $TOKEN" "https://<backend>/v1/projects?limit=1"
```

- It opens every **planner** endpoint and none that needs **admin** (those answer 403).
- A missing, wrong or short token is treated like no credentials: **401**. A session cookie, if sent, is still tried.
- Revoke it by removing the setting (or changing the value) and restarting the backend.
- Make one with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Keep it out of git and chat.
- Calls made with it are recorded under the name `api-token`, so its use can be told apart from people's.
- A browser app on another origin still needs that origin in `PROCINTEL_CORS_ORIGINS`; the `Authorization` header is
  allowed. Verified against a running backend: right token 200, no token 401, wrong token 401, an admin route 403.

## `POST /auth/login` — sign in (open)

<!-- api:generated POST /auth/login -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `username` | string | yes | Account name. |
| `password` | string | yes | Account password. |
| `portal` | one of `planner`, `admin` or null | no | Which sign-in page was used: planner admits planner accounts only, admin admits admins only; empty accepts either. |

<!-- /api:generated -->

`portal` says which sign-in page was used: `"planner"` admits planner accounts only, `"admin"` admits admins only;
leave it out to admit both. On success the answer is the user and the server sets the HttpOnly cookie
`procintel_session` (`Secure` unless `PROCINTEL_COOKIE_SECURE=0`).

```
curl -c jar.txt -X POST https://<backend>/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"username": "ana", "password": "...", "portal": "planner"}'
→ {"username": "ana", "role": "planner", "mode": "local"}
```

Errors, each `{"error": "..."}`: **401** wrong username or password; **401** an administrator account used on the
planner portal (and the reverse); **401** an access request still waiting for approval; **429** after 5 failed attempts
for a username or client, for a few minutes. With `PROCINTEL_AUTH=off` it answers `{"username": "local", "role": "admin", "mode": "off"}`
without checking anything. *(Checked in the code, `routes/auth.py` and `auth/service.py`; the error texts are as written there.)*

## `POST /auth/signup` — ask for a planner account (open)

<!-- api:generated POST /auth/signup -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `username` | string | yes | Wanted account name, 1 to 60 characters. |
| `password` | string | yes | Wanted password; it is checked for strength. |

<!-- /api:generated -->

Creates a *request*, not a working account: it can sign in once an admin approves it (`PATCH /auth/users/{username}`
with `active: true`). Answer `{"ok": true}`. **400** for a bad username or password, or when sign-in is off; **429**
after too many requests from one client (per hour). *(From the code; not called.)*

## `POST /auth/logout` — end the session (open)

<!-- api:generated POST /auth/logout -->

_No parameters and no request body._

<!-- /api:generated -->

No body. Ends the session and clears the cookie. Answer `{"ok": true}`.

## `GET /auth/me` — who am I (open)

<!-- api:generated GET /auth/me -->

_No parameters and no request body._

<!-- /api:generated -->

Signed in:

```
curl -H "Authorization: Bearer $TOKEN" https://<backend>/v1/auth/me
→ {"username": "api-token", "role": "planner", "mode": "local"}
```

Nobody signed in: **401** `{"error": "not signed in", "mode": "local"}`. `mode` is `local` (accounts) or `off`
(no sign-in, everyone is an admin).

## Account management — admin only

Every route below needs the **admin** role: **401** without a session, **403** for a planner or the bearer token. Each
answers `{"users": [...]}`, the full list after the change; a user is
`{"username", "role", "active", "createdAt", ...}` (see `auth/store.py`). *(Documented from the code; these were not called
because the planner token cannot reach them. The example answers are from the code, not called.)*

### `GET /auth/users` — list accounts

<!-- api:generated GET /auth/users -->

_No parameters and no request body._

<!-- /api:generated -->

### `POST /auth/users` — create an account

<!-- api:generated POST /auth/users -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `username` | string | yes | Account name, 1 to 60 characters. |
| `password` | string | yes | Initial password; it is checked for strength. |
| `role` | one of `planner`, `admin` | no | planner can plan and ask; admin can also change settings, data and users. |

<!-- /api:generated -->

Password rules (`auth/passwords.py`): checked for strength; a weak one answers **400** `{"error": "password: ..."}`.
**400** also for a username that exists or is longer than 60 characters.

### `PATCH /auth/users/{username}` — change role, active or password

<!-- api:generated PATCH /auth/users/{username} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `username` | path | string | yes | User name of the account to change |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `role` | one of `planner`, `admin` or null | no | New role: planner or admin. |
| `active` | boolean or null | no | False blocks the account from signing in; true allows it again. |
| `password` | string or null | no | New password, checked for strength. |

<!-- /api:generated -->

Send only what changes. Approving a sign-up request is `{"active": true}`. **400** if you try to disable yourself or
lower your own role ("you cannot remove your own admin access"); **404** for an unknown user.

### `DELETE /auth/users/{username}` — remove an account or decline a request

<!-- api:generated DELETE /auth/users/{username} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `username` | path | string | yes | User name of the account to remove |

<!-- /api:generated -->

**400** for your own account; **404** for an unknown user.

Changing a password from the server's shell, with the password asked for at a hidden prompt:
`python -m procintel.auth set-password NAME` (in the container: `docker exec -it procintel-api python -m procintel.auth set-password NAME`).
