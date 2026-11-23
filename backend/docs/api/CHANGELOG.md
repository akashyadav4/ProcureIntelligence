# API changelog

The API version is `MAJOR.MINOR.PATCH` (`API_RELEASE` in `src/procintel/api/app.py`, shown in Swagger and in `openapi.json` as `info.version`).

- **MAJOR** is the URL version (`/v1`) and the `X-API-Version` header. It changes only for a breaking change, which gets a new prefix beside the old one.
- **MINOR** goes up when something is added that breaks no caller: a new endpoint, an optional parameter, a new field in an answer.
- **PATCH** goes up for a fix or a documentation change that alters no behaviour a caller relies on.

Bump `API_RELEASE`, regenerate `openapi.json` (`python -m procintel.api.openapi_export`) and add a line here in the same change. A test fails if the
major number and the `/v1` prefix disagree.

## 1.0.0 (2026-11-23)

The first versioned release. Every endpoint is under `/v1`; the same paths without it still answer, marked deprecated (`Deprecation: true`,
`Link: <...>; rel="successor-version"`), for the admin app and earlier scripts.

- New: `GET /v1/projects/{id}` gives each report's `pdfUrl` and `textUrl` and the project's `projectUrl`.
- New: `GET /v1/packages/{id}` (package, documents, comparable packages with reasons) and `GET /v1/packages/{id}/risks-and-lessons`.
- New: `POST /v1/packages/{id}/plan-check` and `GET /v1/plan-checks`: review a plan you provide against a configurable checklist.
- Every endpoint has a summary, a description and described parameters; endpoints are grouped by tags; operation ids are readable (`group_handler`).
- Path parameters renamed (the URLs are unchanged): `cid` to `conversation_id`, `sid` to `share_id`, `jid` to `job_id`, `n` to `figure_number`.
- CORS now allows `PATCH` and the `Authorization` header; a shared bearer token (`PROCINTEL_API_TOKEN`) acts as a planner.

Earlier, unversioned releases were `0.1.0`.
