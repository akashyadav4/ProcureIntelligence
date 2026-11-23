# The Debugging tab (`/debug`)

Run one PDF through the document pipeline stage by stage in a sandbox, see what each stage was given, its settings and what it
produced, then ask the document a question and follow the question stages. Role: **admin** for every route. Overview:
[README](README.md). Design and the reasons for the stages: [debug-pipeline-design.md](../debug-pipeline-design.md).

> *(called)* marks answers read inside the container by a test process with sign-in off, using an existing run (the planner
> token gets **403**, verified). Creating, controlling and deleting runs, and asking a question, were **not called**: they
> write sandbox files and spend model calls; their answers are from the code (`api/routes/debug.py`, `debugrun/`).

**Nothing here writes to the corpus, the event log or the job queue.** A run keeps its own database file and folder under the
data folder (`debug/<run id>`); deleting the run removes both. The language, embedding, decision and vision models are the shared
ones, so a run can slow live use while it works.

## How a run goes

A run has a list of **stages** in two parts: `document` (source, identify, extract, tables, figures, chunking, embedding, tagging,
index) and `question` (question, retrieval, evidence, prompt, model, answer). `play`, `step`, `pause` and `reset` act on the
**current part**: the document's until it is done, then the question's once one has been asked. A run's `status` is `ready` (just made, or reset),
`running`, `paused`, `done` or `failed` (with `error`); each stage has its own `status`: `waiting`, `running`, `done`, `stopped` or `failed`.

## `GET /debug/stages` — the stages, in order

<!-- api:generated GET /debug/stages -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* 15 stages, in this order: `source`, `identify`, `extract`, `tables`, `figures`, `chunking`, `embedding`, `tagging`,
`index`, `question`, `retrieval`, `evidence`, `prompt`, `model`, `answer`. Each is `{"id", "name", "part", "does", "number"}`, for example
`{"id": "source", "name": "Source", "part": "document", "does": "Takes the uploaded PDF or the picked corpus report into the sandbox.", "number": 1}`.
This is what draws the canvas.

## Starting a run

### `GET /debug/corpus` — reports to pick from

<!-- api:generated GET /debug/corpus -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `q` | query | string | no, default `` | Words to look for in report titles; empty lists some reports. |
| `limit` | query | integer | no, default `50` | How many reports to return (1 to 200; others are clamped). |

<!-- /api:generated -->

`q` searches titles (empty lists some), `limit` is clamped to 1 to 200 (default 50). *(called)* Each report:
`{"doc_id": "media-b860d21f8248", "title": "...", "doc_type": "Project media", "project_id": "P181295", "doc_date": "2026-10-24", "has_text": true, "has_pdf": false}`.
`has_pdf: false` means the run would have no pictures of pages (project media and notices appear here too).

### `POST /debug/runs` — a run for an uploaded PDF

<!-- api:generated POST /debug/runs -->

**Request body** (`multipart/form-data`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `file` | string | yes |  |

<!-- /api:generated -->

A multipart form with one part `file`. Uses our own text extraction (the same as uploads). Answer: the new run (see below), with status `ready` and every stage `waiting`. **400** `{"error": "not a PDF file"}` or `{"error": "the file is larger than 50 MB"}`. *(From the code; not called.)*

### `POST /debug/runs/corpus` — a run for a corpus report

<!-- api:generated POST /debug/runs/corpus -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `doc_id` | string | yes | The corpus report id, e.g. 40113045 (see GET /debug/corpus) |

<!-- /api:generated -->

`{"doc_id": "40113045"}`. Uses the stored PDF and the World Bank's own text for comparison (`bank_text`). **404**
`{"error": "no report <id> in the corpus"}`. *(From the code; not called.)*

## Reading runs

### `GET /debug/runs` — every run, newest first

<!-- api:generated GET /debug/runs -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* 8 runs; each is the run's header, for example
`{"run_id": "20261120-034424-2c6fd6", "way": "corpus", "doc_id": "40113045", "filename": "40113045.pdf", "title": "Uzbekistan - Solar and Renewable Energy Storage Project", "created": "2026-11-20T03:44:24", "status": "done", "error": null, "corpus_doc_type": "Implementation Completion and Results Report", "project_id": "P181434", "bank_text": true, "has_pdf": true, "page_sizes": [...], "doc_type": "..."}`.
`way` is `corpus` or `upload`.

### `GET /debug/runs/{run_id}` — one run with every stage

<!-- api:generated GET /debug/runs/{run_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `run_id` | path | string | yes | Id of the debug run, as returned when it was created. |

<!-- /api:generated -->

*(called)* The header fields above plus `question`, `classified_as` and **`stages`**: each stage as in `/debug/stages` plus its state.
One, shortened:

```json
{"id": "source", "name": "Source", "part": "document", "number": 1,
 "status": "done", "started": "2026-11-20T03:44:31", "ms": 102,
 "params": {"way in": "corpus", "PDF from": "the pipeline's stored copy"},
 "summary": {"file": "40113045.pdf", "size_kb": 2108, "pages": 41, "sha256": "649a12b630c9", "world_bank_text": true},
 "error": null, "progress": null}
```

`params` are the settings the stage used, `summary` what it produced (counts, sizes), `ms` how long it took, `progress`
`{"done", "total", "note"}` while it is working. **404** `{"error": "no such run"}` for an unknown id (verified).

### `GET /debug/runs/{run_id}/stages/{stage}/items` — a stage's outputs, a page at a time

<!-- api:generated GET /debug/runs/{run_id}/stages/{stage}/items -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `run_id` | path | string | yes | Id of the debug run, as returned when it was created. |
| `stage` | path | string | yes | Stage id, as listed by GET /debug/stages. |
| `offset` | query | integer | no, default `0` | How many items to skip (0 or more). |
| `limit` | query | integer | no, default `100` | How many items to return (1 to 500; others are clamped). |

<!-- /api:generated -->

`offset` (default 0) and `limit` (default 100, at most 500). Answer `{"items": [...], "total": 41, "offset": 0}`. The items depend on the
stage: for `extract`, one per page, comparing our text with the World Bank's *(called)*:
`{"page": 1, "ours": "...", "world_bank": "Report No: LRN00801 ...", "similarity": null}`. **404** `{"error": "no stage 'x'"}` for an unknown
stage and `no such run` for an unknown run.

### Pictures

- `GET /debug/runs/{run_id}/pages/{page}.png`: page `page` of the PDF as an image, made on first request *(called: 200)*. **404**
  `{"error": "this run has no PDF"}` or a message for a page out of range.
- `GET /debug/runs/{run_id}/figures/{figure_number}.png`: figure `n` as cut out of the PDF. **404** `{"error": "no such figure"}`.

<!-- api:generated GET /debug/runs/{run_id}/pages/{page}.png -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `run_id` | path | string | yes | Id of the debug run, as returned when it was created. |
| `page` | path | integer | yes | Page number in the PDF, as the document counts them. |

<!-- /api:generated -->
<!-- api:generated GET /debug/runs/{run_id}/figures/{figure_number}.png -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `run_id` | path | string | yes | Id of the debug run, as returned when it was created. |
| `figure_number` | path | integer | yes | Figure number within the run. |

<!-- /api:generated -->

## Controlling a run

### `POST /debug/runs/{run_id}/{action}` — play, step, pause, reset

<!-- api:generated POST /debug/runs/{run_id}/{action} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `run_id` | path | string | yes | Id of the debug run, as returned when it was created. |
| `action` | path | string | yes | What to do: play, step, pause or reset. |

<!-- /api:generated -->

`action` is `play` (run the current part to the end), `step` (run the next stage only), `pause` (stop after the current step) or
`reset` (stop the run and forget every stage's results and its question; the source document stays and the status goes back to `ready`). No body. Answer: the run as `GET /debug/runs/{run_id}` shows it, after the change; the work then
continues in the background, so poll the run. **400** `{"error": "unknown action 'zzz'; one of ['pause', 'play', 'reset', 'step']"}`
*(called)*; **404** `no such run`.

### `POST /debug/runs/{run_id}/ask` — ask the document a question

<!-- api:generated POST /debug/runs/{run_id}/ask -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `run_id` | path | string | yes | Id of the debug run, as returned when it was created. |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `question` | string | yes | The question to put to this document |

<!-- /api:generated -->

`{"question": "How long did the procurement take?"}`. Needs the document stages done. Starts the question stages (it searches only this
PDF's passages), then use `play` or `step` on the question part. **400** `{"error": "type a question first"}`, `{"error": "run the document's
stages first (not done: ...)"}` or `{"error": "the run is still working; pause or wait for it first"}`. *(From the code; not called.)*

### `DELETE /debug/runs/{run_id}`

<!-- api:generated DELETE /debug/runs/{run_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `run_id` | path | string | yes | Id of the debug run, as returned when it was created. |

<!-- /api:generated -->

Deletes the run's database and folder. Answer `{"deleted": "<run id>"}`; **404** `no such run`. *(From the code; not called.)*
