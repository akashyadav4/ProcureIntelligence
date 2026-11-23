# Source webhooks (`/connectors/{name}/webhook`)

Lets a source system **push** its new or changed items instead of being polled. **Open to the network on purpose**: the caller is a
source system, not a signed-in user, so the request is checked by a **signature**, not a session or the bearer token. Overview:
[README](README.md).

## `POST /connectors/{name}/webhook` — push changed items

<!-- api:generated POST /connectors/{name}/webhook -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | The entity type to push, for example `Notice` (see the connector list). |

<!-- /api:generated -->

`name` is an entity type (`Notice`, `Project`, `Document`, ...; the names in [`/pipeline/connectors`](pipeline.md)). The body is JSON:
`{"items": [ {row}, ... ]}`, 1 to **5000** items, each with the same fields the source's reader returns (including its key field), at most
5 MB.

**Signing.** Send the header `X-Signature: sha256=<hex>`, where `<hex>` is the HMAC-SHA256 of the **raw request body** using the
connector's secret. The secret is set by the operator in the environment as `PROCINTEL_WEBHOOK_SECRET_<NAME>` (for example
`PROCINTEL_WEBHOOK_SECRET_NOTICE`) and is never stored or shown.

```
BODY='{"items": [ ... ]}'
SIG=$(printf %s "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')
curl -X POST https://<backend>/v1/connectors/Notice/webhook -H "X-Signature: sha256=$SIG" -H 'Content-Type: application/json' -d "$BODY"
```

On success the items are compared with the stored state **like a partial read** (an item missing from a push is not a removal), the
events are recorded in a batch of their own, and the rules' actions are queued at high priority. Answer
`{"batch": "<id>", "items": 12, "events": 3, "job": "<job id or null>"}` *(from the code; not called)*. Polling of a pushed source continues daily
to catch pushes lost while the app was down.

Errors, each `{"error": "..."}` (from `routes/webhooks.py` and `pipeline/webhook.py`):

| Code | When |
|---|---|
| 503 + `Retry-After` | data intake is switched off: nothing is stored; the sender should deliver again later. **Verified**: `the webhook refused: data intake is switched off by admin ...` with a `Retry-After` header |
| 413 | body over 5 MB |
| 400 | body is not JSON, `items` is missing or empty or over 5000, or an item lacks its key field |
| 404 | no connector named `name` |
| 403 | push is not set up for it: no `PROCINTEL_WEBHOOK_SECRET_<NAME>` in the environment |
| 401 | bad or missing signature |
| 409 | the connector is in `poll` mode: switch it to `push` first ([`PUT /pipeline/connectors/{name}`](pipeline.md)) |
