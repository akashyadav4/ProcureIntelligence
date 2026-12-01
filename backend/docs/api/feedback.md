# Feedback on answers (`/feedback`)

A rating on an answer, so weak answers and bad citations can be found and fixed. Role: **planner** for sending (the bearer
token works); reading the review needs **admin**. Overview: [README](README.md).

Every answer from [`/ask`](ask.md), `/assess`, the planning chat and the recommendations carries a `meta.responseId`.
Feedback names that id. Sending feedback also queues a background review job that runs when the app is idle.

## `POST /feedback` — rate an answer

<!-- api:generated POST /feedback -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `responseId` | string | yes | The meta.responseId of the answer being rated. |
| `rating` | one of `useful`, `not_useful`, `bad_citation` | yes | useful: the answer helped; not_useful: it did not; bad_citation: a citation does not support its sentence (then citationId is required). |
| `citationId` | string or null | no | Id of the citation that is wrong; required when the rating is bad_citation. |
| `comment` | string or null | no | Optional free-text remark, up to 1000 characters. |

<!-- /api:generated -->

| `rating` | Use when |
|---|---|
| `useful` | the answer helped |
| `not_useful` | it did not help |
| `bad_citation` | a citation does not support the sentence; **`citationId` is then required** (a citation's `id`) |

`comment` is optional free text, up to 1000 characters. `citationId` must be one the response actually showed.

```
curl -X POST https://<backend>/v1/feedback -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"responseId": "0e3d12d156aa42408808abe009209b29", "rating": "bad_citation", "citationId": "40110921:72", "comment": "does not mention bids"}'
→ {"ok": true, "feedbackId": "..."}
```

The success answer is `{"ok": true, "feedbackId": "..."}` *(from the code, `api/routes/feedback.py`; not called, so as not to
add a rating to the real feedback data)*. Errors (verified, all **400**):

| Body | When |
|---|---|
| `{"error": "unknown response id"}` | no answer with that `responseId` |
| `{"error": "bad_citation needs the citation id"}` | `bad_citation` without a `citationId` |
| `{"error": "invalid request", "detail": [...]}` | a `rating` that is not one of the three, or a missing/over-long field |

From the code: **400** `that citation was not part of this response` for a `citationId` the answer did not show.

Accepting or dismissing a recommendation is also a feedback call, with a `comment` of the form `accepted recommendation <id>`;
see [insights](insights.md).

## `GET /feedback/review` — what needs a person's look (admin)

<!-- api:generated GET /feedback/review -->

_No parameters and no request body._

<!-- /api:generated -->

**Admin only**: the planner token gets **403** `{"detail": "this needs the admin role"}` (verified). Documented from the
code, the example is from the code, not called: `{"items": [...], "demoted": [...], "demoteAfter": N}`: the answers and
citations that feedback asks a person to check as of the last review job, the passages demoted from answers because of
repeated bad-citation ratings, and how many such ratings demote one.
