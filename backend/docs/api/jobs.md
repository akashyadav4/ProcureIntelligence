# Background jobs and reload (`/jobs`, `/admin/reload`)

The queue of work done in the background (change detection, drift checks, refreshes, evaluations) and loading refreshed
data without a restart. Role: **admin**. Overview: [README](README.md).

> *(called)* marks answers read inside the container by a test process with sign-in off (the planner token gets **403**,
> verified). Calls that queue, pause or move a job, or reload the data, were **not called**; those answers are from the code
> (`api/routes/jobs.py`, `jobs/store.py`).

Jobs run when the app is idle, so they do not slow a user's request. Each has a priority (`high`, `normal`, `background`;
default per kind) and a status. Statuses seen: `pending`, `running`, `done`; a paused job keeps `pending` with a hold.

## `GET /jobs` — the queue and its state

<!-- api:generated GET /jobs -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* A real answer, shortened:

```json
{
  "jobs": [{"id": "7f6aeb1ef447", "kind": "drift_check", "params": {}, "reason": "scheduled: every 1 day, 0:00:00",
            "status": "done", "created_at": "2026-11-22T14:43:55Z", "started_at": "2026-11-22T14:43:55Z",
            "finished_at": "2026-11-22T14:43:58Z", "cursor": {}, "result": {}, "error": null, "attempts": 0,
            "priority": "normal"}],
  "kinds": {"detect_changes": "normal", "drift_check": "normal", "evaluate": "background", "feedback_review": "normal",
            "index_followup": "background", "pipeline_batch": "normal", "pipeline_batch_light": "normal",
            "prompt_evaluate": "background", "refresh": "normal", "retention": "background", "retrain": "normal",
            "shadow_build": "background"},
  "lightKinds": ["detect_changes", "..."],
  "idleSeconds": 0, "runAfterIdleSeconds": 5, "dedicatedModel": false, "modelsFreeSeconds": null,
  "waitsForModels": true, "running": null, "workerOn": false, "workerMode": "thread", "dataVersion": null
}
```

- **`jobs`**: the 30 most recent, newest first. `result` and `cursor` are what the job produced and where it will resume (they differ by kind);
  `error` is set when it failed; `attempts` counts retries. `progress` is what the job is doing, null until it says something:
  `current` (`name` and `since` of the step it is in, or the one it failed in), `note` (a short remark, for example `retrying ... (attempt 2 of 4
  failed: ReadTimeout)`) and `steps` (the finished steps with their `seconds`).
- **`kinds`**: every kind of job and its default priority. `lightKinds`: kinds that may run while users are active.
- The rest is the worker's state: `workerOn` (is a worker running), `workerMode` (`thread` here: inside the API process),
  `idleSeconds` (how long the app has been idle) against `runAfterIdleSeconds` (how long idle before background work starts),
  `waitsForModels` and `modelsFreeSeconds` (jobs wait while the answering models are in use).

*Caution about the example:* it was read by a separate test process, which does not start the server's own background worker, so
`workerOn`, `running`, `dataVersion` and `modelsFreeSeconds` in it are **not representative** of the live server. Read them from a real
admin call. (`workerOn` is true when the worker thread is alive or the worker runs as a separate process, `workerMode` `external`.)

## `POST /jobs` — queue a job

<!-- api:generated POST /jobs -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `kind` | one of `drift_check`, `retrain`, `refresh`, `feedback_review` | yes | Kind of job to queue: drift_check, retrain, refresh or feedback_review (GET /jobs lists every kind with its default priority). |
| `reason` | string | no | Why it is queued, shown in the job list (up to 200 characters). |
| `priority` | one of `high`, `normal`, `background` or null | no | high, normal or background; empty uses the kind's registered priority. |

<!-- /api:generated -->

`kind` is one of `drift_check`, `retrain`, `refresh`, `feedback_review`; `reason` (up to 200 characters) is shown in the queue;
`priority` overrides the kind's default. Answer `{"queued": "<job id>", "note": null}`, or `{"queued": null, "note": "a job of this
kind is already waiting or running"}` (one of a kind at a time). **403** when the caller is neither a signed-in admin nor an
administrative client address. *(From the code; not called.)*

## Pause, resume or delay a job

Each answers the full `GET /jobs` result, or **409** `{"error": "only a waiting or running job can be paused or moved"}`.

- `POST /jobs/{job_id}/pause`: hold it until resumed; a running one stops after its current step and keeps its place.
- `POST /jobs/{job_id}/resume`: undo a pause or a delay; it runs as soon as the worker can take it.
- `POST /jobs/{job_id}/later` with `{"when": "30m" | "1h" | "2h" | "4h" | "tonight"}`: start no earlier than that time; "tonight" is 22:00
  local time (or now, if that has passed). A running job stops after its current step and resumes then.

<!-- api:generated POST /jobs/{job_id}/pause -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `job_id` | path | string | yes | Id of the job, as listed by GET /jobs. |

<!-- /api:generated -->
<!-- api:generated POST /jobs/{job_id}/resume -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `job_id` | path | string | yes | Id of the job, as listed by GET /jobs. |

<!-- /api:generated -->
<!-- api:generated POST /jobs/{job_id}/later -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `job_id` | path | string | yes | Id of the job, as listed by GET /jobs. |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `when` | one of `30m`, `1h`, `2h`, `4h`, `tonight` | yes | 30m, 1h, 2h or 4h: start no earlier than that; tonight: at 22:00 local time (or now if that has passed). |

<!-- /api:generated -->

## `POST /admin/reload` — load refreshed data without a restart

<!-- api:generated POST /admin/reload -->

_No parameters and no request body._

<!-- /api:generated -->

Reloads the search index and the data the answers use (about a minute). Accepted from a signed-in admin, or from an
administrative client address (the refresh script uses this: `PROCINTEL_ADMIN_CLIENTS`, default this machine only). Answer
`{"ok": true, "seconds": 63.2, "passages": <count>}` *(from the code; not called)*. **409** `{"error": "a reload is already running"}`;
**403** `{"error": "reload is only accepted from an administrative client (PROCINTEL_ADMIN_CLIENTS)"}` for anyone else.
