# Settings (`/config`)

The runtime settings the Settings page shows and changes: models, search and answer thresholds, background work. Role:
**admin** for every route here. Overview: [README](README.md).

> **How the examples were made.** The planner bearer token cannot call admin routes (it gets **403**
> `{"detail": "this needs the admin role"}`, verified). Answers marked *(called)* were read-only calls made inside the
> container by a test process with sign-in switched off, with secrets masked. Anything that changes a setting, key or profile
> was **not called**; those answers are *from the code* (`api/routes/settings.py`, `api/config.py`).

Settings are either environment variables or constants the code reads on every call, so **a change applies to the next
request without a restart**. `save: true` also writes it to `data/config.json`, which is applied again at startup; without
it the change lasts until the backend restarts. Settings that cannot change safely at runtime (the embedding model and its
dimensions, which must match the stored passage vectors) are listed read-only. **API keys are never listed or returned.**

## Settings

### `GET /config` — every setting

<!-- api:generated GET /config -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* 37 settings in the groups Answer checks, Assessment, Background work, Models, Passages and Search; 35 are editable.
One row:

```json
{"key": "llm_max_tokens", "label": "Longest answer (tokens)", "group": "Models", "type": "int",
 "value": 1200, "default": 1200, "editable": true,
 "note": "The most the answer model may write in one reply, in tokens: ...",
 "detail": "A reply cut at this limit is treated as a failure, not an answer", "min": 64.0, "max": 8192.0}
```

`type` is `str`, `url`, `json`, `int`, `float` or `date`; `min`/`max` bound a number; `note` says in plain words what it does,
`detail` is the technical description; `editable: false` means read-only here.

### `PUT /config` — change settings

<!-- api:generated PUT /config -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `values` | object | yes | Setting key to new value; only editable settings are accepted and each is checked against its type and range. |
| `save` | boolean | no | True also writes the values to data/config.json so they apply again after a restart; false changes them until restart. |

<!-- /api:generated -->

`values` maps a setting `key` to its new value. **All values are checked first and none is applied if any fails.**
Answer: `{"settings": [...]}` as above. **400** `{"error": "invalid settings", "detail": {"<key>": "unknown setting" | "read-only here" | "<why>"}}`.

### `POST /config/compare` — try values without applying them

<!-- api:generated POST /config/compare -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `values` | object | yes | Setting key to the value to try; the current settings stay unchanged. |

<!-- /api:generated -->

Measures search quality (keyword and hybrid precision@5 and recall@10 over the evaluation questions) under the current
settings and under the given `values`, then restores the current ones. Answer `{"before": {...}, "after": {...}}`; **400** as
above. Answers are not re-run (that would take about 90 minutes). The settings are module-wide, so a request served during the
second measurement sees the candidate values. *(From the code; not called.)*

## Dev mode: limit the API to chosen projects

Four settings in the group "Data scope" (admin only, like every setting) limit what the rest of the API shows. They are changed like any other
setting (`PUT /config`) and apply from the next request.

| Key | Value | Meaning |
|---|---|---|
| `scope_mode` | `on` or `off` (default `off`) | `on` applies the limit. |
| `scope_projects` | project ids separated by commas, e.g. `P124639,P167817` | The projects a limited role may see. Each is `P` and six digits; anything else is refused with a message. Their data has to be loaded (Data page). |
| `scope_roles` | `planner`, `admin` or `planner,admin` (default `planner`) | The roles that are limited. The shared API token acts as a planner. An admin keeps the whole data unless `admin` is listed. |
| `scope_status` | read-only text | What the three settings do together, for example `On: planner see only P124639, P167817.` |

While it is on, a limited caller sees only those projects, in every answer: the project list and one project, documents and passages, search and
cited answers, packages, notices and awards, the dashboard and assessments, and the options (only the countries of those projects). A project outside
the list answers `404` as if it did not exist. Nothing is deleted: the stored data is whole, an admin who is not limited and the background jobs
see all of it, and switching the mode off shows everything again.

Turned on with no project id, it is not applied (`scope_status` says so). Not limited: tables that hold no project data (exchange rates, firm and
supplier names) and the other stores (accounts, jobs, feedback, saved conversations). *(From the code and a run against a copy of the data; the
example values are the two projects chosen for the first demo.)*

## Saved profiles of settings

A profile is a named set of settings.

- `GET /config/profiles` *(called)*: `{"profiles": [{"name": "Cloud: Claude Sonnet 5.5", "values": {...}, "differs": {...}}]}`;
  `values` is what the profile stores, `differs` the entries that differ from the current settings.
- `POST /config/profiles` with `{"name": "..."}` saves the current settings as a profile (name 1 to 60 characters); **400** for a
  bad name.
- `POST /config/profiles/{name}/apply` with `{"save": false}` applies it; answer `{"settings": [...]}`; **400**
  `{"error": "profile not applied", "detail": ...}`.
- `DELETE /config/profiles/{name}`: answer `{"profiles": [...]}`; **404** `{"error": "no profile with this name"}`.

<!-- api:generated GET /config/profiles -->

_No parameters and no request body._

<!-- /api:generated -->
<!-- api:generated POST /config/profiles -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `name` | string | yes | Profile name, 1 to 60 characters. |

<!-- /api:generated -->
<!-- api:generated POST /config/profiles/{name}/apply -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Name of the saved profile to apply. |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `save` | boolean | no | True also writes the profile's values to data/config.json so they survive a restart. |

<!-- /api:generated -->
<!-- api:generated DELETE /config/profiles/{name} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Name of the saved profile to delete. |

<!-- /api:generated -->

## Model API keys

Keys are **write-only**: no call ever returns one.

### `GET /config/keys` *(called)*

<!-- api:generated GET /config/keys -->

_No parameters and no request body._

<!-- /api:generated -->

```json
{"keys": {"llm": {"set": true, "from": "environment"}, "judge": {"set": true, "from": "environment"}, "batch": {"set": false, "from": null}}}
```

Per model role (`llm` answers, `judge` checks, `batch` background work): whether a key is set and where from (`environment`,
or this page).

- `PUT /config/keys/{role}` with `{"value": "<key>"}` (8 to 512 characters) sets a key for that role; the next call uses it.
  **400** for an unknown role. Answer: the status as above.
- `DELETE /config/keys/{role}` removes a key set on this page (one from the environment applies again). **400** for an unknown
  role.

<!-- api:generated PUT /config/keys/{role} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `role` | path | string | yes | Model role: llm (answers), judge (checks), batch (background work) or embed (embeddings). |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `value` | string | yes | The key itself, 8 to 512 characters; stored write-only and never returned. |

<!-- /api:generated -->
<!-- api:generated DELETE /config/keys/{role} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `role` | path | string | yes | Model role: llm (answers), judge (checks), batch (background work) or embed (embeddings). |

<!-- /api:generated -->

### Provider keys: one key for every model of a provider

- `GET /config/provider-keys` *(called)*: `{"providers": [{"provider": "anthropic", "label": "Anthropic (Claude)", "set": true}, ...]}`
  (12 providers); never the key.
- `PUT /config/provider-keys/{provider}` with `{"value": "<key>"}` saves it; **400** for an unknown provider.
- `DELETE /config/provider-keys/{provider}` removes it.

<!-- api:generated GET /config/provider-keys -->

_No parameters and no request body._

<!-- /api:generated -->
<!-- api:generated PUT /config/provider-keys/{provider} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `provider` | path | string | yes | Provider name, as listed by GET /config/provider-keys. |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `value` | string | yes | The key itself, 8 to 512 characters; stored write-only and never returned. |

<!-- /api:generated -->
<!-- api:generated DELETE /config/provider-keys/{provider} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `provider` | path | string | yes | Provider name, as listed by GET /config/provider-keys. |

<!-- /api:generated -->

## Model profiles: one-click switch of the answer model

- `GET /config/model-profiles` *(called)*: `{"profiles": [{"name": "Cloud: Claude Sonnet 5.5", "model": "anthropic/claude-sonnet-5-5",
  "api_base": "", "extra_body": "", "provider": "anthropic", "active": false}, ...]}`.
- `POST /config/model-profiles` with `{"name": "..."}` saves the answer model as it is set now (name, address, options).
- `POST /config/model-profiles/{name}/apply` switches the answer model to it (kept after a restart; other settings untouched);
  answer `{"settings": [...], "profiles": [...]}`; **400** `{"error": "not switched", "detail": ...}`.
- `DELETE /config/model-profiles/{name}`: **404** `{"error": "no model profile with this name"}`.

<!-- api:generated GET /config/model-profiles -->

_No parameters and no request body._

<!-- /api:generated -->
<!-- api:generated POST /config/model-profiles -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `name` | string | yes | Model profile name, 1 to 60 characters. |

<!-- /api:generated -->
<!-- api:generated POST /config/model-profiles/{name}/apply -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Name of the saved model profile to switch to. |

<!-- /api:generated -->
<!-- api:generated DELETE /config/model-profiles/{name} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Name of the saved model profile to delete. |

<!-- /api:generated -->

## `POST /config/model-test` — check a model now

<!-- api:generated POST /config/model-test -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `role` | one of `llm`, `judge`, `batch`, `embed` | no | llm tests the answer model, judge the model that checks answers, batch the model for background work, embed the embedding model. |

<!-- /api:generated -->

`{"role": "llm" | "judge" | "batch"}` (default `llm`). Sends one short question ("In one short sentence, what is a procurement
plan? ...") to the model as it is set now and reports the reply and the time, so a switch can be checked at once. Answers
`{"ok": true, "model": "...", "address": "...", "seconds": 2.1, "reply": "..."}`, or `{"ok": false, "model": "...", "seconds": ...,
"error": "..."}` with any key in the message replaced by `<key>`; `{"ok": false, "model": null, "error": "no model is set for this
role"}` when the role has none. *(From the code; not called, because it spends a model call.)*
