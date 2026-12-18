# Change detection (`/pipeline`)

How the backend notices that its sources changed: what is tracked, how each source is read, the events found, the rules that
decide what to do about them, and running a detection now. Role: **admin** for every route. Overview: [README](README.md).

> *(called)* marks answers read inside the container by a test process with sign-in off, secrets masked (the planner token
> gets **403**, verified). Calls that change a connector or the rules, or start a run, were **not called**; their answers are
> from the code (`api/routes/pipeline.py`). The rules dry run saves nothing and was called.

**The idea.** Each *entity type* (Notice, Project, Document, ContractAward, ...) is read from its source on a schedule. A
change becomes an *event* (`Notice.added`, `Project.changed`, ...). *Rules* say which events trigger which *actions*
(rebuild tables, refresh the index, raise watch alerts), and a fired rule queues a background [job](jobs.md).

## `GET /pipeline` — everything about detection in one call

<!-- api:generated GET /pipeline -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* Shortened:

```json
{
  "tracked": {"Document": 136, "McpRecord": 55, "Notice": 12158, "Project": 155, "ContractAward": 17706,
              "Indicator": 18762, "McpDocument": 8, "SupervisionDoc": 250},
  "lastRun": {"Notice": {"...": "4 keys: when, items, events, ..."}},
  "events": [{"type": "Data.updated", "key": "all", "changed": [], "detectedAt": "2026-11-06T12:24:17Z", "batch": "20261106-122359-1ec2e9"}],
  "firings": [{"batch": "20261106-122359-1ec2e9", "rule": "watch-alerts", "events": 1, "actions": ["watch_alerts"],
               "job": "311737a1a315", "firedAt": "2026-11-06T12:24:07Z"}],
  "entityTypes": [{"name": "Notice", "every": "1:00:00", "watched": ["notice_type", "notice_version", "notice_date", "award_date", "price_currency", "price_amount", "suppliers"]}],
  "rules": [{"id": "notices-update-packages", "on": ["Notice.added", "Notice.changed"],
             "do": ["apply_notices", "rebuild_tables", "rebuild_firms"], "fields": [], "enabled": true}],
  "customised": false,
  "eventTypes": ["Notice.added", "..."],
  "actions": [{"name": "ingest_documents", "label": "Fetch and write new or changed reports (...)", "minHours": 0}]
}
```

`tracked` counts the records held per entity type. `entityTypes[].every` is how often it is read and `watched` the fields whose
change counts as a change. `rules` are the active rules (`customised: false` means the built-in set; 13 here, 8 entity types,
30 event types, 20 actions). `events` and `firings` are the 50 most recent. A rule has `on` (the events), `do` (the actions, run in
order), `fields` (restrict to changes of these fields; empty means any) and `enabled`. An action's `minHours` is the least time between
two runs of it.

## Sources (connectors)

### `GET /pipeline/connectors` — each source's state

<!-- api:generated GET /pipeline/connectors -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* One of 8:

```json
{"connectors": [{"name": "Notice", "source": "World Bank procurement notices API (search.worldbank.org ...)", "mode": "poll",
                 "every": "1 hour", "settings": {"mode": "poll", "everyHours": 1.0, "enabled": true},
                 "defaults": {"mode": "poll", "everyHours": 1.0, "enabled": true}, "customised": false,
                 "push": {"path": "/connectors/Notice/webhook", "secretSet": false, "secretVar": "<hidden>"},
                 "cursor": "notices newest first, back to 30 days before the newest",
                 "lastRead": "2026-11-07T21:17:18Z",
                 "lastSuccess": {"at": "2026-11-07T21:17:18Z", "items": 100, "events": 0, "note": "newest items only (no removals from a partial read)"},
                 "lastError": null, "failures": 0, "nextRead": "2026-11-07T22:17:18Z"}],
 "backoffCap": "1 day"}
```

`mode` is how the source is read (`poll` here; a source may also take pushes, see [webhooks](webhooks.md)); `failures` is the
count of failed reads in a row, after which reads **back off** up to `backoffCap`. `lastError` says why the last read failed. `push`
shows the webhook path and whether its secret is set (never the secret).

### `PUT /pipeline/connectors/{name}` — change a source

<!-- api:generated PUT /pipeline/connectors/{name} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Name of the source, as listed by GET /pipeline/connectors. |

**Request body** (`application/json`): see the example below

<!-- /api:generated -->

Send the settings to change, for example `{"everyHours": 2, "enabled": true}` (`mode`, `everyHours`, `enabled`); values equal to
the defaults reset them. Answer: the `GET /pipeline/connectors` result. **400** `{"error": "..."}` for an invalid change.
**403** `{"error": "changing a connector is only accepted from an administrative client (PROCINTEL_ADMIN_CLIENTS)"}` unless the
caller is a signed-in admin or an administrative client address. *(From the code; not called.)*

## `GET /pipeline/events` — what was found and done

<!-- api:generated GET /pipeline/events -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `type` | query | string or null | no | Event type (for example Notice.added), an entity name (Notice), or errors, jobs, failed-jobs or refresh. |
| `limit` | query | integer | no, default `20` | Most batches to return; clamped to 1 to 100. |
| `before` | query | string or null | no | Cursor: an ISO timestamp; only earlier events are returned. |

<!-- /api:generated -->

Batches of events, newest first, with the rules they fired and the actions run. `type` filters by event type (an exact type such as `Notice.added`, or an entity name such as `Notice`, which matches
all its events; the special values `errors` (the failed reads and the failed jobs), `jobs` (every job), `failed-jobs` and `refresh` (the full refreshes) return no batches), `limit` is clamped to 1 to 100 (default 20), and `before` is a cursor: an ISO timestamp, and only events
detected **earlier** than it are returned; pass the `at` of the last batch you saw to get the next page. *(called)*
Shortened:

```json
{"batches": [{"batch": "20261106-122359-1ec2e9", "at": "2026-11-06T12:24:17Z", "counts": {"...": "..."},
              "events": [{"type": "...", "key": "...", "changed": [], "detectedAt": "..."}],
              "firings": [{"rule": "watch-alerts", "events": 1, "actions": ["watch_alerts"], "job": "311737a1a315"}],
              "actionsRun": [{"...": "3 keys"}]}],
 "types": ["ContractAward.added", "..."], "more": true,
 "failedReads": [{"entity": "McpRecord", "at": "2026-11-07T06:52:23Z", "message": "RuntimeError: MCP server databricks: RuntimeError: tool ..."}]}
```

`more` says whether older batches exist. **`failedReads`** lists recent source reads that failed (30 here): a source that
stops working shows up here before anywhere else. On this server the Databricks-backed source (`McpRecord`) is failing.

**`jobs`** lists background jobs in the same log (the example above shows none): by default the running ones, the ones with an
error and the full refreshes, newest first. A refresh that failed names the step it failed in (`error`); `progress` shows the step a running job is in
(`current`), a short `note` such as a request being retried, and the steps already done with their seconds (`steps`). A job that failed stays in
the step it failed in. The Event log page re-reads every 5 seconds while a job runs, with the poll header, so this does not hold background jobs back.

*(from the code; not called)* One entry of `jobs`, shortened:

```json
{"job": "b4d917132021", "kind": "refresh", "status": "failed", "reason": "first data build", "at": "2026-12-17T14:02:11Z",
 "finishedAt": "2026-12-17T14:09:40Z", "attempts": 3,
 "error": "RuntimeError: refresh failed at ingest (fresh listings, keep existing ICRs): RuntimeError: GET failed after retries: ...",
 "progress": {"steps": [], "current": {"name": "ingest (fresh listings, keep existing ICRs)", "since": "2026-12-17T14:02:12Z"},
              "note": "retrying search.worldbank.org/api/v3/wds (attempt 2 of 4 failed: ReadTimeout)"}}
```

## Rules

### `POST /pipeline/rules/dry-run` — try rules without saving

<!-- api:generated POST /pipeline/rules/dry-run -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `rules` | array of object | yes | The rules, at most 200, each {id, on, fields, do, enabled}: on = events that trigger it, do = actions it runs; validated by the pipeline. |

<!-- /api:generated -->

`{"rules": [ {id, on, do, fields, enabled}, ... ]}` (at most 200). Replays the last **7 days** of events through the given rules
and through the active ones, and reports what each would have done. Nothing is saved. *(called, with the active rules)*:

```
→ {"days": 7, "candidate": {"batches": 0, "events": 0, "fired": {}, "actions": {}}, "current": {"batches": 0, "events": 0, "fired": {}, "actions": {}}}
```

(Zeros because nothing changed in the last 7 days here.) **400** with what is wrong, per rule: *(called)*
`{"error": "invalid rules", "detail": {"x": "no event chosen; no action chosen"}}`.

### `PUT /pipeline/rules` — save rules

<!-- api:generated PUT /pipeline/rules -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `rules` | array of object | yes | The rules, at most 200, each {id, on, fields, do, enabled}: on = events that trigger it, do = actions it runs; validated by the pipeline. |

<!-- /api:generated -->

Same body as the dry run; replaces the active rules. Answer: the `GET /pipeline` result. **400** as above; **403** unless an admin session or
an administrative client address. *(From the code; not called.)*

### `POST /pipeline/rules/reset` — back to the built-in rules

<!-- api:generated POST /pipeline/rules/reset -->

_No parameters and no request body._

<!-- /api:generated -->

No body. Answer: the `GET /pipeline` result with `customised: false`. **403** as above. *(From the code; not called.)*

## `POST /pipeline/detect` — run detection now

<!-- api:generated POST /pipeline/detect -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `types` | query | string or null | no | Comma-separated entity types, for example Document,Notice. Empty means all. |

<!-- /api:generated -->

Queues a detection run regardless of the intervals: every entity type, or only `?types=Document,Notice`. Answer
`{"queued": "<job id>", "note": null}`, or `{"queued": null, "note": "a detection run is already waiting or running"}`.
**409** while data intake is switched off (it is, on this server: `reading the sources refused: data intake is switched off ...`); **400**
`{"error": "unknown entity types [...]"}`; **403** as above. *(From the code; not called.)*
