# Figure images (`/figures`)

The picture of a figure from a report, as cited in an answer. Role: **planner** (the bearer token works). Overview:
[README](README.md).

## `GET /figures/{doc_id}/{figure_number}` — one figure as a PNG

<!-- api:generated GET /figures/{doc_id}/{figure_number} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `doc_id` | path | string | yes | Report id, as in a citation's docId |
| `figure_number` | path | integer | yes | Figure number within the report, counted from 0 |

<!-- /api:generated -->

`doc_id` is a report's id (a citation's `docId`, see [ask](ask.md)) and `n` the figure's number in it, counting from 0. The answer
is the **image itself**:

```
curl -H "Authorization: Bearer $TOKEN" https://<backend>/v1/figures/40110921/0 -o figure.png
→ 200, Content-Type: image/png, Content-Length: 66142, Cache-Control: private, max-age=86400
```

(Verified for report `40110921`, figure 0.) The picture may be cached for a day by the client.

**404** `{"detail": "no such figure"}` for an unknown report or number, a malformed id (only letters, digits, `_` and `-`,
up to 80 characters) or `n` outside 0 to 999. Note this error is `{"detail": ...}`, unlike most of the API's
`{"error": ...}`.
