# Planning chat (`/assistant`)

A conversation that builds and adjusts a procurement plan: country, project start, deadline and packages. Role:
**planner** (the bearer token works). Overview and conventions: [README](README.md).

**The server keeps nothing between calls.** The conversation and the plan live in the caller; every call carries the
whole conversation (`messages`, at most 60, ending with the planner's latest message) and the current `plan`, and the answer
carries the plan after the change. Keep the plan you get back and send it with the next message.

## `POST /assistant/plan` — one turn of the chat

<!-- api:generated POST /assistant/plan -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `messages` | array of object (ChatMessage) | yes | The conversation so far, ending with the planner's latest message (1 to 60 messages). |
| `plan` | object (ChatPlan) | no | The plan as returned by the previous call; send it back unchanged with the next message. |
| `results` | string | no | The forecast or assessment the page shows, as text, so the assistant can talk about it (up to 12000 characters). |

<!-- /api:generated -->

Limits (checked by the API, **400** otherwise): each message 1 to 2000 characters, `role` `user` or `assistant`; a plan
holds at most 12 packages; a package has `id` (up to 20 characters), `name` (up to 80), `procGroup` (`GO`, `CW`, `CS` or
`NC`) and `methodCode` (up to 10; for example `RFB`, request for bids); `sector`, `estimatedValueUsd`, `description`
(up to 2000), `tenderStart` and `after` are optional. `results` is optional text: the forecast the page is showing, so
the assistant can talk about it.

A real call (answer shortened):

```
curl -X POST https://<backend>/v1/assistant/plan -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"messages": [{"role": "user", "content": "I plan 2 road works packages in Kenya, start March 2027, deadline December 2027"}]}'
```
```json
{
  "intent": "chat",
  "reply": "I set up the plan for Kenya with a start of 2027-03-01 and a deadline of 2027-12-31. It has two civil works packages ...",
  "plan": {"countryCode": "KE", "projectStart": "2027-03-01", "deadline": "2027-12-31",
           "packages": [{"id": "p1", "name": "Road works 1", "procGroup": "CW", "methodCode": "RFB", "description": "road works"},
                        {"id": "p2", "name": "Road works 2", "procGroup": "CW", "methodCode": "RFB", "description": "road works"}]},
  "changes": ["Country: Republic of Kenya", "Project start: 2027-03-01", "Deadline for all awards: 2027-12-31",
              "Added Road works 1 (civil works, Request for Bids)", "Added Road works 2 (civil works, Request for Bids)"],
  "assumptions": [], "notes": [], "needs": [],
  "evidenceQuestion": null, "statistic": null,
  "answer": {"answer": [{"text": "...", "citations": [0]}], "citations": [], "unsupported": false, "...": "same shape as /ask"},
  "steps": ["Read your plan and its forecast", "Updated your plan: Country: Republic of Kenya; ..."],
  "statistics": [],
  "context": {"used": 3212, "budget": 7492, "warn": false, "full": false}
}
```

| Field | Meaning |
|---|---|
| `reply` | What to show as the assistant's message. |
| `plan` | The plan after this turn. Send it back with the next call. |
| `changes` | One line per change made to the plan this turn ("Added Road works 1 ..."); empty when nothing changed. |
| `assumptions`, `notes` | Choices the assistant made for the planner (for example a default method) and remarks to show. |
| `needs` | What it still needs to know before it can plan (country, dates, ...). |
| `intent` | What the message was taken to be. Seen here: `chat`. The code also uses `update_plan`, `explain_plan` and `other`; a conversation that answers from the reports is returned as `chat` with an `answer`. |
| `answer` | Present for chat answers: the same object `/ask` returns (sentences, citations, provenance), shown the same way. |
| `steps` | What the assistant did, in order, for a "working" display. |
| `evidenceQuestion`, `statistic`, `statistics` | A question to put to `/ask`, or a figure to read from `/dashboard/ranking`, when the message needs one: the endpoints that already exist answer those. |
| `context` | How full the conversation is: `used` of `budget` tokens, `warn` near the limit, `full` at it. |

When `context.full` is true the answer is `intent: "other"` with a reply asking to summarize or start again, and the plan
unchanged; call `/assistant/summarize` and send the summary in place of the earlier messages.

Errors: **400** `{"error": "invalid request", "detail": [{"loc": ["body", "messages"], "msg": "Field required"}]}` (verified);
**503** `no language model is configured`; **502** `the language model did not answer: ...` (the caller may retry).
A turn takes a few seconds to about 15; set a client timeout of at least 60 s.

## `POST /assistant/summarize` — compact a long conversation

<!-- api:generated POST /assistant/summarize -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `messages` | array of object (ChatMessage) | yes | The conversation to summarize (1 to 60 messages). |

<!-- /api:generated -->

Answer `{"summary": "..."}`: a short text to send in place of the earlier messages (as one `assistant` or `user` message at
the start of the next call). **503** and **502** as above, and **502** when the model returns no summary. *(From the
code; not called, to avoid spending model calls on it.)*
