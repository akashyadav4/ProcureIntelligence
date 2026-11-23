# Evaluation and labelling (`/evaluation`)

The Quality page: how good the search and the answers are over time, comparisons of changes, the prediction models, and the
labelling queue where a person checks what the judge model decided. Role: **admin** for every route. Overview: [README](README.md).

> *(called)* marks answers read inside the container by a test process with sign-in off (the planner token gets **403**,
> verified). The routes that queue a run or record a label were **not called**; their answers are from the code
> (`api/routes/evaluation.py`, `learning/labelling.py`).

## `GET /evaluation` — quality over time and comparisons

<!-- api:generated GET /evaluation -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* Three parts:

- **`quality`**: one row per evaluation run (28 here). One row, shortened:
  `{"time": "2026-10-25 02:04 UTC", "judged_pairs": 232, "unjudged_in_results": 2, "bm25_p5": 0.64, "hybrid_p5": 0.77, "bm25_r10": 0.62, "hybrid_r10": 0.76, "gate_prec": 0.77, "answered": 15, "answerable": 15, "supported_sentences": 53, "sentences": 55, "refused_traps": 5, "traps": 5, "median_seconds": 23.3, "note": "...", "changesBefore": []}`.
  `bm25_*` is keyword search and `hybrid_*` keyword plus meaning; `p5` is the share of the top 5 results that were relevant and `r10` the share of
  relevant passages found in the top 10. `supported_sentences / sentences` is how many answer sentences were backed by their citations;
  `refused_traps / traps` how many unanswerable questions were correctly refused.
- **`comparisons`**: results of trying a change: `shadows` (shadow builds), `shadowKinds`, `prompts` (candidate prompts against the active
  one) and `models`.
- **`models`**: `retrains` (the prediction model's retraining runs, 8 here) and `driftChecks` (10 here).

## `POST /evaluation/run` — start an evaluation

<!-- api:generated POST /evaluation/run -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `answers` | boolean | no | false: measure search quality only (about a minute); true: answers too (about 10 minutes, and model calls) |

<!-- /api:generated -->

`{"answers": false}`: search quality only (about a minute); `{"answers": true}`: answers too (about 10 minutes, and model calls). Queues a
background [job](jobs.md). Answer `{"queued": "<job id>", "note": null}`, or `{"queued": null, "note": "an evaluation is already waiting or running"}`.
**403** unless a signed-in admin or an administrative client address. *(From the code; not called.)*

## Labelling

A person confirms or corrects what the judge model decided, which makes the evaluation trustworthy. Labels record the labeller's
pseudonymous id.

### `GET /evaluation/labelling` — the queue

<!-- api:generated GET /evaluation/labelling -->

_No parameters and no request body._

<!-- /api:generated -->

*(called)* Shortened:

```json
{
  "judge": {"items": [{"qid": "q15", "question": "What were the effects of restructuring on procurement plans?",
                       "chunkId": "40112523:53", "passage": "Both PMUs were staffed ...", "judge": true,
                       "judgeModel": "openai/saluki-27b"}],
            "agreement": {"...": "2 keys"}},
  "sentences": {"items": [{"key": "q28|Delays in bid evaluation were caused by ...", "qid": "q28", "sentence": "...",
                           "passages": {"40110921:84": "Fiduciary compliance was ..."}, "answerModel": false, "independent": true}],
                "sentences": 285, "disagreements": 7, "decided": {"...": "3 keys"}},
  "questions": [{"kind": "refused_question", "question": "What typically goes wrong with road works tenders in Kenya?",
                 "responses": 3, "comments": [], "inSet": false}]
}
```

`judge.items` are passages the judge called relevant or not, for a person to confirm (10 here); `sentences.items` are answer sentences whose
support two judges disagreed on (7 of 285); `questions` are questions users asked that the system refused, which could join the
evaluation set.

### `POST /evaluation/labels/judge` — label a passage

<!-- api:generated POST /evaluation/labels/judge -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `qid` | string | yes | The evaluation question id, e.g. q15 |
| `chunkId` | string | yes | The passage id, e.g. 40112523:53 |
| `relevant` | boolean | yes | true if the passage helps answer the question, false if it does not |

<!-- /api:generated -->

`{"qid": "q15", "chunkId": "40112523:53", "relevant": true}`. Answer: the queue as above after the change. **404** `{"error": "..."}` for an
unknown question or passage. *(From the code; not called.)*

### `POST /evaluation/labels/sentence` — label an answer sentence

<!-- api:generated POST /evaluation/labels/sentence -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `key` | string | yes | The sentence key from the labelling queue: question id, then the sentence |
| `supported` | boolean | yes | true if the cited passages support the sentence, false if they do not |

<!-- /api:generated -->

`{"key": "q28|Delays in bid evaluation ...", "supported": true}` (the `key` from the queue). Answer: the queue. **404** for an unknown key.
*(From the code; not called.)*

### `POST /evaluation/questions` — add a question to the evaluation set

<!-- api:generated POST /evaluation/questions -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `question` | string | yes | The question to add to the evaluation set |
| `answerable` | boolean | yes | true if the reports should be able to answer it, false for a question that should be refused |
| `note` | string or null | no | Optional remark for the reviewers |

<!-- /api:generated -->

`{"question": "...", "answerable": true, "note": "optional"}`. Answer `{"added": {...}, ...the queue}`. **400** `{"error": "the question is empty"}` or
`{"error": "this question is already in the evaluation set"}`. *(From the code; not called.)*
