# API changelog

The API version is `MAJOR.MINOR.PATCH` (`API_RELEASE` in `src/procintel/api/app.py`, shown in Swagger and in `openapi.json` as `info.version`).

- **MAJOR** is the URL version (`/v1`) and the `X-API-Version` header. It changes only for a breaking change, which gets a new prefix beside the old one.
- **MINOR** goes up when something is added that breaks no caller: a new endpoint, an optional parameter, a new field in an answer.
- **PATCH** goes up for a fix or a documentation change that alters no behaviour a caller relies on.

Bump `API_RELEASE`, regenerate `openapi.json` (`python -m procintel.api.openapi_export`) and add a line here in the same change. A test fails if the
major number and the `/v1` prefix disagree.

## 1.10.0 (2026-12-22)

- Added: the `journey` group (`/v1/journey/...`), the Procurement Specialist journey. Routes: `GET /v1/journey/rule-pack`, `PUT|GET /v1/journey/projects/{id}/ppsd`, `GET /v1/journey/projects/{id}/ppsd/history`, `POST /v1/journey/projects/{id}/ppsd-checks`, `PATCH /v1/journey/findings/{id}`, `GET /v1/journey/packages/{id}/state`, `PUT /v1/journey/packages/{id}/state/{step}`, `GET|PUT /v1/journey/packages/{id}/plan-links`, `POST /v1/journey/packages/{id}/plan-checks`, `PUT|GET /v1/journey/packages/{id}/award`, `POST /v1/journey/packages/{id}/bidding-checks`, `PUT|GET /v1/journey/packages/{id}/evaluation`, `POST /v1/journey/packages/{id}/evaluation-checks`, `POST|GET /v1/journey/packages/{id}/brief`, `POST /v1/journey/packages/{id}/brief/sign`, `GET /v1/journey/packages/{id}/brief/export`, `PUT|GET /v1/journey/packages/{id}/outcome`, `POST /v1/journey/feedback`, `GET /v1/journey/packages/{id}/evidence-pack`, `GET /v1/journey/packages/{id}/evidence-pack/export`, `GET /v1/journey/findings`, `GET /v1/journey/packages/{id}/entries/{step}`, `GET /v1/journey/packages/{id}/plan-row`, `GET|POST /v1/journey/projects/{id}/ppsd-reading`, `POST /v1/journey/packages/{id}/bidding-reading`, `POST /v1/journey/packages/{id}/evaluation-reading`, `GET /v1/journey/packages/{id}/rules`.

## 1.9.0 (2026-12-20)

- Added: **dev mode**, a limit on what the API shows. Settings (`GET/PUT /v1/config`) has a new group "Data scope": `scope_mode` (on or off),
  `scope_projects` (project ids, e.g. `P124639,P167817`) and `scope_roles` (planner, admin, or both; default planner), and a read-only `scope_status`.
  While it is on, a caller whose role is listed sees only those projects in every answer: the project list and one project, documents and passages,
  search and cited answers, packages, notices and awards, the dashboard, assessments and the options (only the countries of those projects). A project
  outside the list answers 404 as if it did not exist. The shared API token acts as a planner, so it is limited by default; an admin keeps the whole
  data unless admin is listed. A change applies from the next request. No endpoint or field changed. See [config.md](config.md).

## 1.8.0 (2026-12-18)

- Changed: a data build no longer waits on a World Bank source that is down. A request is tried again only for errors that can clear (5xx, 429, timeouts, an error page in place of JSON), up to 3 times with growing waits; a request that keeps failing closes its route after 3 in a row; one pull has a time budget (3 hours). The governance indicators, exchange rates and contract awards are optional steps: when their source does not answer they are skipped, the data they already hold is kept, and the refresh finishes with `warnings` in its log (`refresh_log.changes`) instead of failing.
- Added: `GET /v1/pipeline/events` also returns `jobs` (the running jobs, the jobs with an error and the full refreshes; newest first), each with `status`,
  `error` and `progress`. New `type` filters: `jobs`, `failed-jobs`, `refresh`; `errors` now includes failed jobs. A refresh job names the step it failed in
  (`refresh failed at ingest (...): ...`), where it used to say only "see table refresh_log".
- Added: every job in `GET /v1/jobs` has `progress` (null until it says something): `current` (the step it is in, or the one it failed in), `note` (for example
  a request being retried) and `steps` (the finished steps with their seconds).
- Added: the setting `only_projects` (env `PROCINTEL_ONLY_PROJECTS`), in the Background work group: project ids separated by commas; the data build then loads
  only the completion reports of those projects. A bad id is refused.
- Changed (no caller affected): change detection waits, with a note, when the table a source starts from is not built yet, instead of failing the job.

## 1.7.0 (2026-11-25)

- Changed (additive): `GET /v1/projects/{id}` now returns **every document the World Bank has published for the project** in `documents` (it used to list
  only the reports we hold), each with `type`, `date`, `pdfUrl`, `textUrl`, `pageUrl` and `held`; new `documentCount`, `documentsByType` and `documentsComplete`
  (false when the World Bank could not be reached and only held documents are listed). No second call is needed; `GET /v1/projects/{id}/documents` stays for its
  type filter and paging. The existing document fields keep their names.

## 1.6.0 (2026-11-25)

- Changed (additive): each milestone in `GET /v1/packages/{id}/timeline` (and `/v1/projects/{id}/package-timelines`) now has `plannedDays`, `actualDays` and
  `predictedDays`, counted from the tender notice (day 0), plus `predictedDate`. Predicted for the milestones that are not done and have a forecast: evaluation
  (the award forecast), signing and completion; none for a package whose contract has ended. Milestones are also listed when the plan has no row for the package.
  See [packages.md](packages.md).

## 1.5.0 (2026-11-25)

- New: `GET /v1/packages/{id}/timeline`: the stages of a package (draft documents to tender notice, tender to award, award to signing, tender to signing,
  signing to completion), each with planned days, actual days (stages that are over) and predicted days (stages that are not), and every milestone of
  the package's row in the public procurement plan with its planned and actual date. A package whose contract has ended gets no predictions.
- New: `GET /v1/projects/{id}/package-timelines`: the same for every package of a project.
  See [packages.md](packages.md).

## 1.4.0 (2026-11-25)

- New: `GET /v1/packages/{id}/actions`: what to do about one package before its procurement plan is finalized. Reads the package's row in the project's
  latest public procurement plan, lists blank and unreadable core fields, checks lessons from past reports against the plan row (`applies`,
  `does_not_apply`, `insufficient_evidence`; `applies` always has words from the plan behind it), and gives an action for each lesson that applies, with
  sources. Takes tens of seconds (a language model reads the plan). 422 when the project has no readable public plan or the plan has no row for the package.
  See [packages.md](packages.md).

## 1.3.0 (2026-11-25)

- New: `GET /v1/projects/{id}/documents`: every document the World Bank has published for the project (procurement plans, appraisal document, agreements,
  environmental and social plans, audits, reports ...), with type, date, PDF and text links, and whether we hold it. Read from the World Bank's public
  documents API when asked and kept for up to an hour; falls back to the documents we hold (`complete: false`). `GET /v1/projects/{id}` is unchanged.
  See [README.md](README.md#projects).

## 1.2.0 (2026-11-23)

- New: `GET /v1/metrics` (admin, or a scraper with `PROCINTEL_METRICS_TOKEN`): requests and latency by route, requests in flight, memory and the views
  cache of the replica that answers; `?format=prometheus` for a scraper. See [health.md](health.md).
- Faster: the monitoring views and `GET /v1/packages/{id}` keep a finished answer for up to 60 s (`PROCINTEL_VIEWS_CACHE_SECONDS`, 0 = off); a data
  refresh, a status-rules edit or a new day drops it. No change to any answer.
- New: bearer tokens issued by Microsoft Entra ID are accepted when `PROCINTEL_OIDC_ISSUER` and `PROCINTEL_OIDC_AUDIENCE` are set.

## 1.1.0 (2026-11-23)

- New: `POST /v1/timeline-predictions`: the predicted timeline of a package that is still being **planned** (no package id yet). Send the country,
  group and method (and optionally value, sector, description, project and a planned tender date); get the predicted days from tender to award
  (typical and slow case, chance of more than 180 days), the stage lengths, and, with a planned tender date, the dates of award, contract
  signing and contract end. See [timeline.md](timeline.md).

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
