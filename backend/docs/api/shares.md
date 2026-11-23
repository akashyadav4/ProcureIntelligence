# Shared links (`/shares`)

A temporary read-only link to a **snapshot** of a plan or an assessment, for sending to someone. Role: **planner** (the
bearer token works). Overview: [README](README.md).

- The snapshot is the body you send, as it was; it does **not** change when the plan does.
- Links expire after `PROCINTEL_SHARE_DAYS` days (default **7**, allowed 1 to 90). They are `plan` or `assessment` links.
- Every call needs a signed-in planner, **including opening a link**: the link is not public. (The web app's `/shared?id=...`
  page asks to sign in.)
- Only the creator can edit or delete a link (an admin can delete any). Anyone else gets 404.
- A snapshot may be at most 2 MB as JSON.
- The `id` is 8 to 40 letters, digits, `_` or `-` (verified: 16 characters).

## `POST /shares` — make a link

<!-- api:generated POST /shares -->

_No parameters and no request body._

<!-- /api:generated -->

`kind` is `plan` or `assessment`; `body` is the same body the page sends to [`/export/plan`](exports.md) or
`/export/assessment`.

```
curl -X POST https://<backend>/v1/shares -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"kind": "plan", "body": {"title": "Docs example", "packages": []}}'
→ {"id": "rpcOdUYab39xKe_g", "kind": "plan", "createdAt": "2026-11-23T03:37:34Z", "expiresAt": "2026-11-30T03:37:34Z"}
```

Errors (verified): **400** `{"error": "kind must be one of plan, assessment"}`; **400** `{"error": "send {kind, body}"}` when
`body` is missing or not an object; **400** `too large to share` over 2 MB.

## `GET /shares/{share_id}` — open a link

<!-- api:generated GET /shares/{share_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `share_id` | path | string | yes | Share link id: 8 to 40 letters, digits, underscores or dashes |

<!-- /api:generated -->

```
→ {"id": "rpcOdUYab39xKe_g", "kind": "plan", "body": {"title": "Docs example", "packages": []},
   "createdBy": "api-token", "createdAt": "2026-11-23T03:37:34Z", "expiresAt": "2026-11-30T03:37:34Z"}
```

**404** `{"error": "this link has expired or does not exist"}` for an unknown, expired, deleted or malformed id.

## `PUT /shares/{share_id}` — edit the snapshot behind the same link

<!-- api:generated PUT /shares/{share_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `share_id` | path | string | yes | Id of the share link to update |

<!-- /api:generated -->

Send `{"body": {...}}`. The answer is the link as `GET` shows it. Observed: **saving also resets `createdAt` and
`expiresAt`**, so an edit renews the link for another full period. **404** `{"error": "no such link of yours"}` for someone
else's or an unknown link; **400** for a malformed body or over 2 MB.

## `DELETE /shares/{share_id}` — end a link now

<!-- api:generated DELETE /shares/{share_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `share_id` | path | string | yes | Id of the share link to delete |

<!-- /api:generated -->

Answer `{"deleted": "<id>"}`; afterwards the link answers 404 (verified). **404** `{"error": "no such link of yours"}` for
someone else's link (an admin may delete any).
