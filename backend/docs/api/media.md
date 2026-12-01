# Project photos and videos (`/media`)

Photos and videos attached to a project (and optionally one of its packages) by planners. A captioned item also becomes
citable evidence. Role: **planner** (the bearer token works). Overview: [README](README.md).

- Anyone signed in as a planner can **see** every project's media; the uploader, or an admin, can **remove** an item.
- **Accepted types:** `gif`, `jpeg`, `jpg`, `png`, `webp` (images, up to **20 MB**) and `mov`, `mp4`, `webm` (videos, up to
  **200 MB**).
- Like uploads, **media upload is off while data intake is off** (409). It is off on this server at the time of writing
  (verified), so the upload example is from the code.
- The demo data holds a few items marked `synthetic: true` (uploaded by `synthetic-demo`): made-up site photos with
  "(synthetic)" in the caption. Do not treat them as real.

## `GET /media` — media of some projects

<!-- api:generated GET /media -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `projectIds` | query | string | yes | One project id or several separated by commas, for example `P181295,P143689` (at most 20 are used). |

<!-- /api:generated -->

`projectIds` is required: one id or several separated by commas (at most 20 are used). Newest first, at most 60 items. A real
answer, shortened:

```json
{"items": [
   {"id": "b860d21f8248", "projectId": "P181295", "packageRef": "P181295/SB-MID-441789-CW-RFQ", "kind": "image",
    "contentType": "image/jpeg", "filename": "site-1.jpg", "size": 33910,
    "caption": "Earthworks on the access road, chainage 2+400 (synthetic)", "takenOn": "2026-10-24",
    "uploadedBy": "synthetic-demo", "uploadedAt": "2026-10-31T23:41:43Z", "synthetic": true,
    "url": "/media/b860d21f8248/file"}
 ],
 "accepted": ["gif", "jpeg", "jpg", "mov", "mp4", "png", "webm", "webp"]}
```

`url` is the path of the file (add the backend address, and send credentials). `packageRef` and `takenOn` can be `null`.
**400** `invalid request` when `projectIds` is missing (verified).

## `GET /media/{media_id}/file` — the file

<!-- api:generated GET /media/{media_id}/file -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `media_id` | path | string | yes | The media id: 12 hexadecimal characters, from the media list. |

<!-- /api:generated -->

Returns the image or video itself with its `Content-Type`, `Accept-Ranges: bytes` and `Cache-Control: private, max-age=86400`.
**Byte ranges** work so a video can play and seek: `Range: bytes=0-99` answers **206** with `Content-Range: bytes 0-99/33910`
(verified); a range past the end answers **416** (verified). **404** `{"error": "no such media"}` for an unknown or malformed id
(the id is 12 hexadecimal characters).

## `POST /media` — add a photo or video

<!-- api:generated POST /media -->

**Request body** (`multipart/form-data`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `file` | string | yes |  |
| `projectId` | string | yes | The project to attach it to, for example `P181295`. |
| `packageRef` | string | no | Optional: a package id in that project. |
| `caption` | string | no | Optional: what the picture or video shows; a caption makes it citable evidence. |
| `takenOn` | string | no | Optional: the date it was taken, `YYYY-MM-DD`. |

<!-- /api:generated -->

A **multipart form**: `file` plus the text fields `projectId` (required), `packageRef`, `caption` and `takenOn` (`YYYY-MM-DD`).

```
curl -X POST https://<backend>/v1/media -H "Authorization: Bearer $TOKEN" \
  -F "file=@site.jpg" -F "projectId=P181295" -F "caption=Earthworks, chainage 2+400" -F "takenOn=2026-10-24"
```

Answer: the item, as in the list. Errors, each `{"error": "..."}`: **409** intake is off (verified: `the media upload refused:
data intake is switched off by admin ... since 2026-11-11...`); **400** an unsupported type (lists the accepted ones), an
unknown project (`unknown project 'X'`) or a bad `takenOn`; **413** a file over its size limit. *(The success answer is
from the code, not called, because uploads are off.)*

## `DELETE /media/{media_id}` — remove

<!-- api:generated DELETE /media/{media_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `media_id` | path | string | yes | The media id: 12 hexadecimal characters, from the media list. |

<!-- /api:generated -->

Answer `{"removed": "<id>"}`. **404** `{"error": "no such media"}` for an unknown id or an item that is not yours (an admin
may remove any). Verified for an unknown id; the success answer is from the code, not called.
