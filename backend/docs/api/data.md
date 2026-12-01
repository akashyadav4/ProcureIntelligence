# The data layer (`/data`)

What the Data page shows: every layer's live state, the data model, the target architecture, the data-intake switch, source
checks and syncs. Role: **admin** for the whole group; the routes that change something also need an admin session or an
administrative client address (`PROCINTEL_ADMIN_CLIENTS`). Overview: [README](README.md).

> *(called)* marks answers read inside the container by a test process with sign-in off, secrets masked (the planner token
> gets **403**, verified). Routes that change something, check a source or start a sync were **not called**; their answers
> are from the code (`api/routes/data/__init__.py`).

## `GET /data/overview` — every layer and the flow

<!-- api:generated GET /data/overview -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* Shortened:

```json
{
  "generatedAt": "2026-11-23T03:46:25Z",
  "selectedSource": "local",
  "contract": {"version": "v0", "versions": ["v0"], "error": null, "tables": [{"...": "7 keys per table"}]},
  "sources": [{"name": "local", "selected": true, "configured": true, "store": "duckdb", "path": "/data/procintel.duckdb", "lastCheck": {"...": "9 keys"}}],
  "serving": {"backend": "duckdb", "asOf": "2026-11-01T19:18:03Z", "tables": 42, "rows": 569469,
              "contractRows": {"chunk": 29506, "notices": 12443, "...": "..."}, "sizeMB": 356.3, "rollbackCopy": null},
  "vectorStore": {"backend": "memory", "url": null},
  "syncs": [],
  "refresh": {"startedAt": "2026-11-01 19:11:53", "finishedAt": "2026-11-01 19:18:03", "status": "ok", "error": null, "steps": [{"...": "..."}]},
  "connectors": [{"name": "Notice", "mode": "poll", "every": "1 hour", "lastSuccess": {"...": "..."}, "failures": 0, "nextRead": "...", "due": true, "enabled": true}],
  "jobs": [{"id": "7f6aeb1ef447", "kind": "drift_check", "status": "done", "reason": "scheduled: every 1 day, ..."}]
}
```

`selectedSource` is the data source in use (here `local`, DuckDB; the others in `sources` are the configured alternatives such as
Databricks). `contract` is the serving contract the data must meet; `serving` is what is loaded now: tables, rows, size and when
it was built. The answer also holds `intake` (the switch, below), `coverage`, `versions` and `graph` (the flow as nodes and edges, for the diagram); they
are left out above. `refresh` is the last data refresh and its steps.

## Data sources and syncs

### `POST /data/sources/{name}/check` — check a source against the contract

<!-- api:generated POST /data/sources/{name}/check -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Data source to check, for example parquet. |

<!-- /api:generated -->

Runs a check of one source (`local` or another configured one) against the serving contract now and answers its result (the
same object as `lastCheck` in the overview). **404** `{"error": "unknown data source 'x'"}`; **403** `{"error": "checking a data
source is only accepted from an administrative client (PROCINTEL_ADMIN_CLIENTS)"}`. *(From the code; not called: checking a
Databricks source contacts it.)*

### `POST /data/sync` — queue a sync

<!-- api:generated POST /data/sync -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `source` | string | yes | The data source to sync from, e.g. parquet (see GET /data/overview for the configured ones) |
| `apply` | boolean | no | false: a dry run that only reports; true: apply the changes |

<!-- /api:generated -->

`{"source": "parquet", "apply": false}`: a **dry run** unless `apply` is true. Answer `{"queued": "<job id>", "note": null}`, or
`{"queued": null, "note": "a sync is already waiting or running"}`. **404** unknown source; **409** while intake is off; **403** as
above. *(From the code; not called.)*

### `GET /data/syncs` — recent sync runs

<!-- api:generated GET /data/syncs -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `limit` | query | integer | no, default `20` | How many runs to return, newest first (1 to 100; others are clamped). |

<!-- /api:generated -->

`limit` 1 to 100 (default 20; others are clamped). *(called)* `{"syncs": []}`: none have run on this server.

## The data-intake switch

One switch stops all data coming in: source reads, uploads, syncs, approvals and detection runs.

### `GET /data/intake`

<!-- api:generated GET /data/intake -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)*
```json
{"on": false, "by": "admin (via Claude)", "at": "2026-11-11T23:09:03+00:00",
 "reason": "user: no data intake or processing for now",
 "held": [{"id": "44dacbe28ea0", "kind": "detect_changes", "reason": "scheduled: every 1:00:00"}]}
```

`held` lists the jobs waiting because intake is off (2 on this server).

### `POST /data/intake` — switch it

<!-- api:generated POST /data/intake -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `on` | boolean | yes | false switches all data intake off; true switches it back on |
| `reason` | string or null | no | Why, shown to everyone who hits the switch |

<!-- /api:generated -->

`{"on": false, "reason": "..."}` (or `{"on": true}` to resume). Records who and when. Answer: the state as above, plus `firstBuildJob`: switching on before a full build has finished queues the
full data build (a `refresh` job: fetch, tables, chunks, embeddings, tags, models; follow it under `/jobs`), and this is its id, otherwise null.
**403** as above. A fresh container install starts with intake **off** (`PROCINTEL_INTAKE_DEFAULT=off`), so nothing is fetched until an admin switches it on.
*(From the code; not called, to leave the switch as it is.)*

## The data model

### `GET /data/model` — every table, its keys and links

<!-- api:generated GET /data/model -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* Measured on the source in use. Shortened:

```json
{
  "version": "v0", "source": "local",
  "kinds": {"observation": "what one source said, as received", "entity": "the thing itself, with one stable id",
            "link": "a connection between two tables", "evidence": "documents and what is cut out of them for search",
            "derived": "computed by the backend from other tables"},
  "tables": [{"name": "procurement_check", "topic": "checks", "kind": "derived", "target": "rating_obs (procurement rating)",
              "description": "One completion report's procurement rating check", "builtBy": "procintel.prediction.procurement_rating",
              "key": ["doc_id", "..."], "columns": [{"...": "7 keys"}], "present": true, "rows": 55, "standardColumns": ["_as_of", "..."]}],
  "references": [{"from": "procurement_check", "column": "doc_id", "to": "document_m", "toColumn": "doc_id", "note": null, "rowsSet": 55, "orphans": 0}]
}
```

24 tables and 26 references here. A reference's `orphans` counts rows whose target does not exist (0 is healthy); `rowsSet` how
many rows have the column filled. Fixed on 2026-11-23: this endpoint answered 500 inside the container before the image included the
`contracts/` folder.

## The target architecture

### `GET /data/target` — PRISM at the end state

<!-- api:generated GET /data/target -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* The end-state description from `docs/data/target-architecture.yaml`: for each part, what exists today and what is
missing. Shortened:

```json
{"about": {"title": "PRISM at the end state", "summary": "...", "outcomes": ["..."], "stakeholders": "...", "platform": "Databricks lakehouse, Unity Catalog, ..."},
 "layers": [{"...": "2 keys"}], "nodes": [{"...": "10 keys"}], "edges": [{"...": "3 keys"}],
 "counts": {"have": 20, "partial": 44, "missing": 22}, "intakeOn": false,
 "file": "docs/data/target-architecture.yaml", "version": "77e122e84d45", "updated": null}
```

14 layers, 86 parts, 111 arrows. `counts` is how many parts exist (`have`), partly exist (`partial`) or are missing. `version` identifies
the file's content, for the edit below. The call also checks that every document a part links to exists.

### `PUT /data/target` — save an edited architecture

<!-- api:generated PUT /data/target -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `version` | string | yes | The version you read with GET /data/target; the save is refused if the file changed since |
| `nodes` | array of object | yes | Every part of the architecture, as GET /data/target returns them |
| `edges` | array of object | yes | Every arrow between parts, as GET /data/target returns them |

<!-- /api:generated -->

`{"version": "<the version you read>", "nodes": [...], "edges": [...]}`. Saved only if the checks pass **and** the file has not
changed since you read it. Answer: the same as `GET`. **409** `{"error": "..."}` when the file changed meanwhile (read again and
redo); **400** `{"error": "..."}` when a check fails (an unknown field, text too long, a linked document that does not exist);
**403** as above. *(From the code; not called.)*

## `GET /data/openapi` — the API description

An admin-only copy of the OpenAPI document (`openapi`, `info`, `paths`, `components`), for the admin app's API-docs page. It works
while `PROCINTEL_DOCS=off` hides the public `/docs` and `/openapi.json`. It is **not in the API description itself**
(it is excluded from it), which is why it has no generated table. *(called: 200)*
