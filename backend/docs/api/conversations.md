# Saved conversations (`/conversations`)

Each signed-in user's own saved chats: the planning chat (`plan`) and Ask (`ask`). Role: **planner** (the bearer
token works; it has its own conversations, under the account `api-token`). Overview: [README](README.md).

Conversations are **private to the caller**: a user sees and changes only their own (matched by a pseudonymous id,
never the username). The server keeps the newest **100** per user and kind, and one conversation may be at most
1.5 MB as JSON. `messages` is stored as sent, so the caller decides the message shape (the apps store
`{"role": "user" | "assistant", "content": "..."}` and extra fields they need).

An `id` is chosen by the caller: 8 to 64 letters, digits or hyphens (a UUID works).

## `GET /conversations` — list, newest first

<!-- api:generated GET /conversations -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `kind` | query | string | no, default `plan` | Kind of conversation: plan or ask |

<!-- /api:generated -->

```
curl -H "Authorization: Bearer $TOKEN" "https://<backend>/v1/conversations?kind=ask"
→ {"items": [{"id": "docs-example-0001", "title": "What causes delays?", "updatedAt": "2026-11-23T03:27:15.212378Z", "messages": 2}]}
```

`title` is taken from the first question; `messages` is how many there are. **400** `{"error": "unknown kind"}` for a kind
other than `plan` or `ask`.

## `GET /conversations/{conversation_id}` — open one

<!-- api:generated GET /conversations/{conversation_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `conversation_id` | path | string | yes | Conversation id: 8 to 64 letters, digits or dashes |

<!-- /api:generated -->

```
→ {"id": "docs-example-0001", "kind": "ask", "title": "What causes delays?",
   "messages": [{"role": "user", "content": "What causes delays?"}, {"role": "assistant", "content": "..."}],
   "updatedAt": "2026-11-23T03:27:15.212378Z"}
```

**404** `{"error": "unknown conversation"}` when the id is not yours, does not exist, or is malformed.

## `PUT /conversations/{conversation_id}` — save (create or replace)

<!-- api:generated PUT /conversations/{conversation_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `conversation_id` | path | string | yes | Conversation id you choose: 8 to 64 letters, digits or dashes |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `kind` | string | yes | plan (the planning chat) or ask (Ask) |
| `messages` | array of object | yes | The messages in the order they were sent, stored as given (at most 400, 1.5 MB in all) |

<!-- /api:generated -->

Creates the conversation, or replaces its messages when it exists. Answer `{"id", "title", "updatedAt"}` (verified).
**400** `{"error": "..."}` for: a malformed id (`bad id`), a kind other than `plan`/`ask`, an empty `messages` list
(`nothing to save`), or a conversation over the size limit (`this conversation is too long to save`).
More than 400 messages is refused by validation (400, `invalid request`).

## `DELETE /conversations/{conversation_id}` — remove

<!-- api:generated DELETE /conversations/{conversation_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `conversation_id` | path | string | yes | Id of the conversation to delete |

<!-- /api:generated -->

Answer `{"ok": true}` (verified, and the id then answers 404). **400** `{"error": "bad id"}` for a malformed id.

*Verified against the running backend: save, list, open, delete, the unknown kind, the empty save and the 404 after
deleting. The test conversation was removed afterwards.*
