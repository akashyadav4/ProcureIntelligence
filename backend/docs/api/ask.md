# Cited answers to questions (`/ask`, `/passages`)

Free-text questions answered from the World Bank reports, every sentence tied to the passages that support it. Role:
**planner** (the bearer token works). Overview and conventions: [README](README.md).

How an answer is made, and what to expect: the question is searched by keyword and by meaning, the passages are judged
for relevance by the language model, it writes sentences from the passages that passed, and a second model checks each
sentence against the passage it cites. If nothing relevant is found the answer says so instead of guessing
(`unsupported: true`). When the checking model is unavailable, the evidence and support are checked by word overlap
instead and `meta.caveats` says so ("Decision model unavailable; ...", from the code).

## `POST /ask` — one answer

<!-- api:generated POST /ask -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `question` | string | yes | The question in plain words, 1 to 1000 characters. |
| `countryCode` | string or null | no | Only use reports about this country (code from GET /options); empty means all countries. |
| `procGroup` | one of `GO`, `CW`, `CS`, `NC` or null | no | Only use reports about this procurement group (GO, CW, CS or NC); empty means all. |

<!-- /api:generated -->

`countryCode` narrows the search to one country (two-letter code). `procGroup` narrows to a kind of procurement:
`GO` goods, `CW` civil works, `CS` consulting services, `NC` non-consulting services. Leave both out for the widest
search; a country with little data often finds nothing relevant (verified: a Kenya-only question returned
`unsupported: true`, the same question without the country returned cited answers).

```
curl -X POST https://<backend>/v1/ask -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"question": "What causes delays in bid evaluation?"}'
```

The answer, shortened (a real call; text and lists trimmed):

```json
{
  "answer": [
    {"text": "In one project, procurement delays, including delays in bid evaluation, ...", "citations": [0]}
  ],
  "citations": [
    {"id": "40110921:72", "docId": "40110921",
     "docType": "Implementation Completion and Results Report",
     "title": "Peru - Modernization of Water Supply and Sanitation Services",
     "section": "B. Environmental, Social, And Fiduciary Compliance ¶51",
     "quote": "Fiduciary compliance was maintained with some delays. ...",
     "url": "https://documents.worldbank.org/curated/en/...",
     "projectId": "P157043", "projectName": "Modernization of Water Supply and Sanitation Services",
     "countryCode": "PE"}
  ],
  "unsupported": false,
  "fallback": null,
  "meta": {"source": "live", "generatedAt": "2026-11-23T03:21:23+00:00", "caveats": ["Sentences written by ... checked by ..."],
           "responseId": "0e3d12d156aa42408808abe009209b29"},
  "provenance": {"model": "anthropic/claude-sonnet-5-5", "basis": [{"kind": "...", "label": "...", "detail": "..."}], "kinds": {"evidence": 3}}
}
```

- **`answer`** is a list of sentences; each `citations` is a list of **positions in the `citations` array** (0 is the
  first). Show a sentence with its citations as footnotes.
- **`citations`** are the passages used: report, section, a short `quote`, and the link to the report. The full passage
  is at `GET /passages/{id}`.
- **`unsupported: true`** is the **"evidence is insufficient" signal**: no passage supported an answer, so nothing is cited and nothing is
  claimed from the reports. Show it as "not enough evidence", never as an answer. `answer` is then empty and `fallback` carries a general
  answer written without evidence (`fallback.answer`, with no citations); show it as such.
- **`meta.caveats`** are plain sentences a reader should see (which model wrote and which checked, conflicts between
  reports, ratings that disagree). **`provenance`** says which model and which kinds of basis the answer rests on.
- Each call is logged against a pseudonymous id of the caller, for the Quality page.

Errors: **400** `{"error": "invalid request", "detail": [...]}` for a missing `question`; **401** without credentials.
Read `meta.caveats` on every answer: it is where degraded checking and conflicts between reports are stated.

## `POST /ask/stream` — the same, as it is made

<!-- api:generated POST /ask/stream -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `question` | string | yes | The question in plain words, 1 to 1000 characters. |
| `countryCode` | string or null | no | Only use reports about this country (code from GET /options); empty means all countries. |
| `procGroup` | one of `GO`, `CW`, `CS`, `NC` or null | no | Only use reports about this procurement group (GO, CW, CS or NC); empty means all. |

<!-- /api:generated -->

Same request body as `/ask`. The response is **server-sent events** (`text/event-stream`): lines `data: {json}` separated by
blank lines. Use it for a chat window that shows progress.

| `type` | Carries | When |
|---|---|---|
| `stage` | `text`: what is happening ("Searching the reports…", "Checking which of 12 passages help answer it…") | several, in order |
| `passages` | `items`: the passages found, each with `projectId`, `projectName`, `countryCode`, `section`, `docType` and more (the final `citations` are the ones actually used) | once the search is done |
| `sentence` | one written and checked sentence, a preview of the final answer | as each is written *(from the code, `answering/answer.py`; not seen in the one stream observed, which sent only `stage`, `passages` and `done`)* |
| `done` | `result`: exactly the `/ask` answer above | last |
| `error` | `message`: what failed (at most 300 characters) | ends the stream |

```
curl -N -X POST https://<backend>/v1/ask/stream -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"question": "What causes delays in bid evaluation?"}'
data: {"type": "stage", "text": "Searching the reports…"}
data: {"type": "passages", "items": [{"projectId": "P157043", ...}]}
data: {"type": "done", "result": {"answer": [...], "citations": [...], ...}}
```

Through a proxy, make sure it passes each event on at once (the response sends `Cache-Control: no-cache, no-transform`
and `X-Accel-Buffering: no`). Verified through the Cloudflare tunnel: events arrive.

## `GET /passages/{chunk_id}` — one passage in full

<!-- api:generated GET /passages/{chunk_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `chunk_id` | path | string | yes | Passage id, as given in a citation, for example 40110921:72 |

<!-- /api:generated -->

`chunk_id` is a citation's `id`. Answer: the same object as a citation, with `kind` added (`text` here).

```
curl -H "Authorization: Bearer $TOKEN" "https://<backend>/v1/passages/40110921:72"
→ {"id": "40110921:72", "docId": "40110921", "docType": "Implementation Completion and Results Report",
   "title": "...", "section": "...", "quote": "...", "url": "https://documents.worldbank.org/...", "projectId": "P157043",
   "projectName": "...", "countryCode": "PE", "kind": "text"}
```

**404** `{"error": "no passage <id>"}` for an unknown id.
