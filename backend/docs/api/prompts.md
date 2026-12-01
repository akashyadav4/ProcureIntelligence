# Prompts (`/prompts`)

The instructions given to the language model for each job (writing answers, checking relevance, summarizing a chat, ...),
with their saved versions. Role: **admin**. Overview: [README](README.md).

> *(called)* marks answers read inside the container by a test process with sign-in off (the planner token gets **403**, verified).
> The two routes that change anything were **not called**; their answers are from the code (`api/routes/prompts.py`,
> `core/prompts.py`).

A prompt has numbered **versions**: `0` is the default text shipped with the code, each save adds the next number as a **candidate**, and exactly one
version per prompt is **active**. Saving never changes what is in use; activating does.

## `GET /prompts` — every prompt with its versions

<!-- api:generated GET /prompts -->

_No parameters and no request body._

<!-- /api:generated -->

*(called; the two plan-check prompts were added afterwards and are read from the code)* 16 prompts: `answer`, `chat_summary`, `chat_converse`, `chat_agent`, `clarify`, `answer_related`, `generalize`,
`evidence_gate`, `rephrase`, `precedents`, `problem_check`, `problem_kind`, `judge_relevance`, `judge_support`, the two for [plan check](plan-check.md): `plan_extract` (copies out the facts with their words) and `plan_check` (judges one check), and `package_actions` (judges one past lesson against a package's plan row, for [`GET /packages/{id}/actions`](packages.md)). One, shortened:

```json
{"prompts": [
  {"name": "answer", "label": "Answer writer",
   "usedBy": "Ask: writes the cited sentences (procintel.answering.answer)",
   "evaluatedBy": "answers", "active": 0,
   "versions": [{"version": 0, "text": "You answer questions for procurement planners using ONLY the ...",
                 "active": true, "created": null, "note": null, "activated": null, "evaluation": null}]}
]}
```

`evaluatedBy: "answers"` means saving a new version queues an evaluation against the active one. `created`, `note`,
`activated` and `evaluation` fill in as versions are saved, activated and evaluated.

## `POST /prompts/{name}` — save a new version (candidate)

<!-- api:generated POST /prompts/{name} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Prompt name, as listed by GET /prompts. |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `text` | string | yes | The prompt text, 1 to 8000 characters. |
| `note` | string | no | What changed and why, up to 300 characters (optional). |

<!-- /api:generated -->

`text` is 1 to 8000 characters (not blank), `note` up to 300. The new version is **not active**. Answer
`{"version": 3, "evaluationJob": "<job id or null>"}`: the new number, and the id of the background evaluation job for prompts
used in answering (see [jobs](jobs.md)). **403** `{"error": "changing a prompt is only accepted from an administrative client (PROCINTEL_ADMIN_CLIENTS)"}`
when the caller is neither a signed-in admin nor an administrative client address; **404** `{"error": "no prompt named 'x'"}`;
**400** `{"error": "a prompt cannot be empty"}`. *(From the code; not called.)*

## `POST /prompts/{name}/activate` — use a version

<!-- api:generated POST /prompts/{name}/activate -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `name` | path | string | yes | Prompt name, as listed by GET /prompts. |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `version` | integer | yes | Version number to activate; 0 is the default text shipped with the code. |

<!-- /api:generated -->

`{"version": 2}` makes that version the one in use from the next request. Answer `{"prompts": [...]}` as the list above.
**404** `{"error": "no version 2 of prompt 'answer'"}`; **403** as above. *(From the code; not called.)*
