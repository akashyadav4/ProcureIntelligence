# Uploads (`/intake`)

Add a report or other document, then follow it through reading, classifying and linking to projects. Role: **planner**
(the bearer token works). Overview: [README](README.md).

- A planner **uploads and sees only their own files**. An admin sees every upload and may remove any; a planner removes
  their own.
- A completion report uploaded by a planner **waits for an admin to approve** it before it joins the evidence everyone
  searches (status `awaiting_approval`, then `POST .../approve`).
- The same content twice (same SHA-256) is recorded as a `duplicate` of the first and not processed again.
- **The switch.** An admin can switch data intake off (Settings). While it is off, uploading and approving answer
  **409**. On this server it is **off** at the time of writing (verified), so the upload examples below are from the code.

Accepted formats: `docx`, `htm`, `html`, `md`, `pdf`, `txt`, up to **50 MB**. A scanned PDF needs OCR, which may not be
available (the upload then ends `needs_review`).

## `GET /intake/uploads` — the caller's uploads

<!-- api:generated GET /intake/uploads -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `limit` | query | integer | no, default `50` | The most uploads to return, 1 to 200 (clamped). |

<!-- /api:generated -->

Newest first, at most `limit` (1 to 200, default 50). Real answer (nothing uploaded yet):

```
→ {"uploads": [], "formats": ["docx", "htm", "html", "md", "pdf", "txt"], "maxMb": 50, "all": false}
```

`all` is `true` for an admin, whose list holds every user's uploads. An upload is:

| Field | Meaning |
|---|---|
| `upload_id` | the id, used in the other calls |
| `filename`, `format`, `size`, `sha256` | what was sent |
| `uploaded_by`, `uploaded_at` | a pseudonymous id of the uploader, and the UTC time |
| `status` | where it is: `received` (just stored), then processing; `duplicate`, `failed`, `needs_review` (too little text, or a scan with no OCR), `awaiting_approval` (a planner's completion report), `removed`, and the final states (see `stages`) |
| `stages` | each step it passed, with what it found: `[{"stage": "extract", "at": "...", "detail": "12 pages, 31,402 characters"}, ...]`; steps seen in the code are `received`, `extract`, `classify`, `link`, `done`, `approved`, `add`, `removed` |
| `doc_type`, `type_confidence` | what kind of document it was judged to be, and how sure |
| `links` | the projects and countries found in it (`null` until linked) |
| `doc_id` | the document id once added to the evidence |
| `error` | why it failed, when it did |

*(Field list from `intake/store.py`; no upload existed to show a real record.)*

## `POST /intake/uploads` — upload a file

<!-- api:generated POST /intake/uploads -->

**Request body** (`multipart/form-data`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `file` | string | yes |  |

<!-- /api:generated -->

A **multipart form** with one part named `file`: `curl -X POST -H "Authorization: Bearer $TOKEN" -F "file=@report.pdf" https://<backend>/v1/intake/uploads`.
Answer: the new upload record (status `received`); the rest happens in the background in a few seconds, so poll
`GET /intake/uploads/{upload_id}`. Errors, each `{"error": "..."}`:

| Code | When |
|---|---|
| 409 | intake is switched off (verified: `the upload refused: data intake is switched off by admin ... since 2026-11-11...: user: no data intake or processing for now`) |
| 400 | an unsupported file type (the message lists the accepted ones), or an empty file |
| 413 | larger than 50 MB |

## `GET /intake/uploads/{upload_id}` — one upload

<!-- api:generated GET /intake/uploads/{upload_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `upload_id` | path | string | yes | The upload id from the upload record (`upload_id`). |

<!-- /api:generated -->

The record above. **404** `{"error": "no such upload"}` for an unknown id **or someone else's upload** (a planner cannot tell
the difference). Verified for an unknown id.

## `DELETE /intake/uploads/{upload_id}` — remove

<!-- api:generated DELETE /intake/uploads/{upload_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `upload_id` | path | string | yes | The upload id from the upload record (`upload_id`). |

<!-- /api:generated -->

Removes the stored file and anything added from it. Answer: the removed record (status `removed`, with the `stages` saying
what was deleted). **404** as above. *(From the code; not called.)*

## `POST /intake/uploads/{upload_id}/approve` — admin only

<!-- api:generated POST /intake/uploads/{upload_id}/approve -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `upload_id` | path | string | yes | The id of the upload that awaits approval. |

<!-- /api:generated -->

Adds a planner's waiting completion report to the evidence. **Admin only**: the planner token gets **403**
`{"detail": "this needs the admin role"}` (verified). **409** while intake is off; **400** `{"error": "..."}` for an upload not
awaiting approval; **404** for an unknown id. *(The success answer is from the code, not called.)*
