# Shadow builds (`/shadows`)

A shadow build is a candidate change to how the data is prepared (for example cutting long paragraphs semantically) that is built
and **evaluated beside the live data** before it replaces anything. Role: **admin**. Overview: [README](README.md).

> *(called)* marks the read-only answer, read inside the container by a test process with sign-in off (the planner token gets
> **403**). The action route was **not called**; its answers are from the code (`api/routes/shadows.py`).

## `GET /shadows` — what exists and what can be built

<!-- api:generated GET /shadows -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)*

```json
{"shadows": [{"name": "semantic", "status": "evaluated", "built_at": "2026-10-25T19:36:27Z", "evaluated_at": "2026-10-25T19:46:25Z",
              "metrics": {"...": "3 keys"}, "note": "1009 paragraphs (2334 passages) re-split into 2461 passages; ...",
              "promoted_at": null, "label": "Semantic chunking of over-long paragraphs"}],
 "available": [{"name": "semantic", "label": "Semantic chunking of over-long paragraphs"}]}
```

`shadows` are the builds that exist, with their `status` (here `evaluated`), when they were built and evaluated, their `metrics` and when
(if ever) promoted. `available` are the kinds that can be built. Results also show on the [evaluation](evaluation.md) page.

## `POST /shadows/{name}/{action}` — build, evaluate, promote or discard

<!-- api:generated POST /shadows/{name}/{action} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Shadow build name, as listed by GET /shadows. |
| `action` | path | one of `build`, `evaluate`, `promote`, `discard` | yes | What to do: build, evaluate, promote or discard. |

<!-- /api:generated -->

`action` is one of:

| `action` | What it does | Answer |
|---|---|---|
| `build` | queues a background job that builds the shadow | `{"queued": "<job id>", "note": null}` |
| `evaluate` | queues a job that measures search quality of the live index and of the shadow on the evaluation questions | same |
| `promote` | queues a job that **swaps the shadow's tables in as the live ones** (the old tables are kept with a `__previous` suffix) | same |
| `discard` | deletes the shadow at once | `{"discarded": "<name>"}` |

If a job of that kind is already waiting or running: `{"queued": null, "note": "a job of this kind is already waiting or running"}`. **404**
`{"error": "no shadow build named 'x'"}`; **400** `invalid request` for an action outside the four; **403** `{"error": "<action> of a shadow
build is only accepted from an administrative client (PROCINTEL_ADMIN_CLIENTS)"}` unless a signed-in admin or an administrative client address.
`promote` changes what every user sees: read the evaluation first. *(From the code; not called.)*
