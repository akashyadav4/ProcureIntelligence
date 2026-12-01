# Word exports (`/export`)

Word files of what a page shows: a procurement plan, or a package assessment. Role: **planner** (the bearer token
works). Overview: [README](README.md).

Both are `POST`s that **return the file itself** (not JSON): `Content-Type:
application/vnd.openxmlformats-officedocument.wordprocessingml.document`, with
`Content-Disposition: attachment; filename="<name>-<date>.docx"`. Save the response body as a `.docx`. The file is made
**from the body you send**, so send the same data the page is showing; nothing is looked up. The caller's username is
written into the document as its author.

## `POST /export/plan` — the plan

<!-- api:generated POST /export/plan -->

_No parameters and no request body._

<!-- /api:generated -->

The body is free-form JSON (the page's own plan, not a fixed schema). The fields the document reads (from
`reports/word.py`): `title`, `projectStart`, `deadline`, `packages` (a list; at most **200**, each with `id`, `name`, ...),
`plan` (`end50` and `end90` dates, `bottleneck` a package id, `rows`) and `forecasts` (by package id).

```
curl -X POST https://<backend>/v1/export/plan -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title": "Docs example plan", "projectStart": "2027-03-01", "deadline": "2027-12-31",
       "packages": [{"id": "p1", "name": "Road works 1"}],
       "plan": {"end50": "2027-09-01", "end90": "2027-11-15", "bottleneck": "p1", "rows": []}, "forecasts": {}}' \
  -o plan.docx
```

Verified: **200**, `filename="Docs-example-plan-2026-11-23.docx"` (the title, made safe, plus today's date), a valid
Word file of about 37 KB. **400** `{"error": "send the plan: packages, forecasts and the scheduled plan"}` when `packages` is
not a list or has more than 200 entries (verified with an empty body).

## `POST /export/assessment` — one package assessment

<!-- api:generated POST /export/assessment -->

_No parameters and no request body._

<!-- /api:generated -->

The body is `{"request": <what was sent to /assess>, "response": <the whole answer /assess returned>}`, optionally with
`accepted`: the mitigations the planner accepted from the [recommendations](insights.md), each `{title, text, ...}`. **Send the
real `/assess` answer** as `response`: the document reads its `timeline`, `prediction`, `stages`, `risks`, `governance`,
`wgi` and `precedents`, and a missing inner field is not checked.

```
# 1. assess, 2. send request and response together
curl -X POST https://<backend>/v1/export/assessment -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"request": {"countryCode": "KE", "procGroup": "CW", "methodCode": "RFB", ...}, "response": { ...the /assess answer... }}' \
  -o assessment.docx
```

Verified with a real `/assess` answer: **200**, `filename="assessment-KE-CW-RFB-2026-11-23.docx"`, a valid Word file of about 39 KB.

Errors: **400** `{"error": "send the assessment: request and response"}` when `response` is not an object (verified).
**Not validated inside:** a `response` that lacks fields the document needs (verified: a hand-made answer without
`prediction.basis`) answers **500**, not 400. Send the unmodified `/assess` answer to avoid it.
