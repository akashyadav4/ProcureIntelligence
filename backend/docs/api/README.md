# PRISM backend API

What the frontend needs to know to call the backend: what kind of API it is, where it is, how to sign in, what the
answers look like, and the project endpoints in detail.

## What it is and where

- A **REST API over HTTP**; requests and answers are **JSON**. One FastAPI server (`backend/`).
- **Where:** the address the backend runs at. Locally that is `http://127.0.0.1:8000`
  (`PYTHONPATH=src .venv/bin/python -m uvicorn procintel.api.app:app --host 127.0.0.1 --port 8000`); the Docker
  Compose stack serves it on `http://localhost:8100`. Paths below are added to that address **and the version prefix `/v1`**: `GET /projects` means
  `GET http://127.0.0.1:8000/v1/projects`. See [Versioning](#versioning).
- **Reading it:** with the backend running,
  - `/docs` is an interactive page (Swagger UI) listing every route, its parameters and the exact answer shape;
  - `/redoc` is the same as a readable reference;
  - `/openapi.json` is the machine-readable description.

  These three are on unless `PROCINTEL_DOCS=off`, which the demo settings use and which any backend reachable from the
  internet should keep. **Without running anything:** [`openapi.json`](openapi.json) in this folder is a committed copy
  (111 paths, all under `/v1`). A test fails when it drifts from the code; regenerate it with
  `PYTHONPATH=src .venv/bin/python -m procintel.api.openapi_export`.
- **Types for TypeScript:** the spec can generate them with a tool such as `openapi-typescript`, for example
  `npx openapi-typescript backend/docs/api/openapi.json -o src/api-types.ts` (that tool's standard usage; not yet run
  against this spec).

## Versioning

- **Every endpoint is under `/v1`**, the major version: `GET /v1/projects`, `POST /v1/packages/{id}/plan-check`. Pages in this folder name
  endpoints without the prefix to keep them short; every example `curl` uses it.
- **A breaking change would be a new `/v2` beside `/v1`**, and `/v1` would keep working for a stated period. Changes that do not break a
  caller (a new endpoint, a new optional parameter, a new field in an answer) are made in `/v1`: so a client must **ignore fields it does not
  know**.
- **Every answer carries `X-API-Version: 1`.** The full release number (`1.0.0`: major.minor.patch) is `info.version` in the API description and is explained, with each change, in [CHANGELOG](CHANGELOG.md).
- **The same paths without `/v1` still work** (`GET /projects`), because the admin app and earlier scripts use them. They are **deprecated**: each
  answer has `Deprecation: true` and `Link: </v1/projects>; rel="successor-version"`. New code should use `/v1`. FastAPI's own pages (`/docs`,
  `/redoc`, `/openapi.json`) are not versioned. The API description itself (`openapi.json`, 111 paths) lists only the `/v1` paths, and its `info.version`
  is the API's own version (`1.0.0`).

## Calling it from a web app

The browser should not call the backend directly. The admin app (`admin/`) shows the pattern and the frontend can copy
it: the browser calls its **own server** at `/api/backend/<path>`, and a small route
(`admin/src/app/api/backend/[...path]/route.ts`) forwards the request, with its cookie, to the backend address in the
`API_URL` setting. That keeps the session cookie on one origin and needs no CORS. The typed client is
`admin/src/lib/api/client.ts` (the Debugging tab's calls are in `admin/src/lib/api/debug.ts`).

## Signing in and roles

- `POST /auth/login` with `{"username": "...", "password": "...", "portal": "planner" | "admin"}`. On success the
  answer is the user, and the server sets an HttpOnly session cookie, `procintel_session`; send it on later calls
  (a browser does this by itself, `curl` needs `-c` and `-b`). `POST /auth/logout` ends it; `GET /auth/me` says who is
  signed in (401 when nobody).
- Two roles, **planner < admin**: an admin may call everything a planner may. A call without a session gets **401**; a
  signed-in user whose role is too low gets **403**.
- **Code that cannot hold a cookie** (scripts, another team's dev server) can send a fixed shared token instead:
  `Authorization: Bearer <token>`, set by the operator as `PROCINTEL_API_TOKEN`. It acts as a planner, never an admin.
  Details: [auth.md](auth.md).
- With `PROCINTEL_AUTH=off` (local development) there is no sign-in and every caller is an admin.
- The cookie is `Secure` unless `PROCINTEL_COOKIE_SECURE=0`: plain `http` on a host other than localhost needs that.

## Try it in Postman

Every endpoint can be imported into a new Postman collection from the OpenAPI file:

1. **Import:** in Postman choose **Import**, then `backend/docs/api/openapi.json` (or the running backend's own `http://127.0.0.1:8100/openapi.json`), and import it as a new collection. It holds all the endpoints, grouped by area.
2. **Environment:** import [`postman/prism-local.postman_environment.json`](postman/prism-local.postman_environment.json) (variables `baseUrl`, default `http://127.0.0.1:8100`, and `token`), select it, and paste your `PROCINTEL_API_TOKEN` (from `backend/.env`) into `token`. Keep the token out of git: it stays in your Postman, not in the file.
3. **Authorization:** on the collection's Authorization tab choose **Bearer Token** with `{{token}}`; every request inherits it. The spec has no server or auth section, so this is set once by hand. If an imported request shows no host, use `{{baseUrl}}`.

The token acts as a planner. Admin endpoints answer 403 with it; for those sign in as the admin (`POST /v1/auth/login`) and Postman keeps the session cookie. Import the file again after the API changes (`docs/api/CHANGELOG.md` lists releases).

## Conventions

- **Errors:** `404` gives `{"error": "no such project"}`; a request that fails validation gives **400** with
  `{"error": "invalid request", "detail": [{"loc": [...], "msg": "..."}]}`.
- **Dates** are plain `"YYYY-MM-DD"` strings (UTC dates); **money** is a number in US dollars.
- Field names are camelCase in the endpoints described below; check the spec for each route.
- **Missing values are `null`**, never empty strings.

## What is where

One page per area, each with every endpoint: who may call it, its parameters, a real request and answer, the errors and what the
fields mean. **Planner** means a signed-in planner, an admin, or the bearer token; **admin** needs an admin account.

| Page | Endpoints | Who may call | What it does |
|---|---|---|---|
| [auth](auth.md) | `/auth/*` | open; account routes admin | sign-in, the bearer token, accounts |
| [Projects](#projects) (below) | `/projects` | planner | every project, one project, and all the documents the World Bank lists for it |
| [packages](packages.md) | `/packages/{id}`, `/packages/{id}/risks-and-lessons` | planner | one package with its documents, comparable packages, risks and lessons |
| [plan-check](plan-check.md) | `/packages/{id}/plan-check`, `/plan-checks` | planner | review a plan you provide against the checklist: Pass, Flag or Not checkable with evidence |
| [timeline](timeline.md) | `/timeline-predictions` | planner | the predicted timeline (days, and dates from a planned start) of a package still being planned |
| [monitoring](monitoring.md) | `/monitoring/*`, `/freshness` | planner (status rules: admin) | projects with active procurement, packages and forecasts, source freshness |
| [assess](assess.md) | `/assess`, `/assess/goal`, `/options` | planner | assess a planned package, the form options |
| [ask](ask.md) | `/ask`, `/ask/stream`, `/passages/{id}` | planner | cited answers to questions, streamed or whole |
| [assistant](assistant.md) | `/assistant/*` | planner | the planning chat |
| [conversations](conversations.md) | `/conversations/*` | planner | each user's saved chats |
| [dashboard](dashboard.md) | `/dashboard/*` | planner | overview figures, rankings, heat map, records |
| [insights](insights.md) | `/insights/*` | planner | watch-list, alerts, recommendations, trend |
| [intake](intake.md) | `/intake/*` | planner (approve: admin) | uploads |
| [media](media.md) | `/media/*` | planner | project photos and videos |
| [exports](exports.md) | `/export/*` | planner | Word files of a plan or an assessment |
| [shares](shares.md) | `/shares/*` | planner | temporary read-only links |
| [figures](figures.md) | `/figures/*` | planner | the image of a cited figure |
| [feedback](feedback.md) | `/feedback`, `/feedback/review` | planner (review: admin) | ratings of answers |
| [config](config.md) | `/config/*` | admin | settings, keys, profiles, model switch |
| [prompts](prompts.md) | `/prompts/*` | admin | the model prompts and their versions |
| [jobs](jobs.md) | `/jobs/*`, `/admin/reload` | admin | background jobs, loading refreshed data |
| [pipeline](pipeline.md) | `/pipeline/*` | admin | change detection: sources, events, rules |
| [data](data.md) | `/data/*` | admin | the data layers, model, target architecture, intake switch |
| [evaluation](evaluation.md) | `/evaluation/*` | admin | quality over time and the labelling queue |
| [shadows](shadows.md) | `/shadows/*` | admin | candidate data builds, evaluated before use |
| [debug](debug.md) | `/debug/*` | admin | the Debugging tab: one PDF through the pipeline ([design](../debug-pipeline-design.md)) |
| [webhooks](webhooks.md) | `/connectors/{name}/webhook` | open, signed | sources pushing changes |
| [health](health.md) | `/health` | open | is the server up |

Every endpoint appears in exactly one page, and a test (`tests/test_api_docs.py`) fails when one is added to the API without one.
The parameter and request-body tables in the pages are generated from the API description; run
`PYTHONPATH=src .venv/bin/python -m procintel.api.docs_export` after changing an endpoint, then add the written part.

`/docs` has the full list with every parameter.

## Projects

Every project in the data (157 today), not only the ones with procurement packages.

### `GET /projects`

A page of projects, newest board approval first.

| Parameter | Meaning |
|---|---|
| `q` | part of the project name or id, any case |
| `country` | two-letter country code, e.g. `SB` |
| `active` | `true`: the closing date has not passed; `false`: it has; omit for both. A project with no closing date matches neither |
| `tracked` | `true`: has packages with active procurement; `false`: has none |
| `limit` | page size, 1 to 200 (default 50) |
| `offset` | how many projects to skip (default 0) |

`total` counts all the projects matching the filters, so a page can show "31 to 60 of 124". Example,
`GET /projects?country=SB&limit=1`:

```json
{
    "total": 1,
    "limit": 1,
    "offset": 0,
    "projects": [
        {
            "projectId": "P181295",
            "name": "Community Access and Urban Services Enhancement Project II",
            "country": {
                "code": "SB",
                "name": "Solomon Islands",
                "region": "East Asia and Pacific"
            },
            "sector": null,
            "lendingInstrument": "Investment Project Financing",
            "commitmentUsd": 20200000.0,
            "approvedOn": "2024-10-15",
            "closingDate": "2030-09-30",
            "status": "Active",
            "openToday": true,
            "tracked": true,
            "packages": {
                "active": 48,
                "finished": 26,
                "stale": 3,
                "replaced": 0
            }
        }
    ]
}
```

### `GET /projects/{project_id}`

One project: the same facts, a procurement summary, the newest status-report rating (`isr`, null when none) and **every
document the World Bank has published for it** (`documents`, newest first; no second call is needed). It answers for **every** project, including one with no packages (zero counts); only an
unknown id gives 404. Example, `GET /projects/P181295` (documents shortened):

```json
{
  "projectId": "P181295",
  "name": "Community Access and Urban Services Enhancement Project II",
  "country": {
    "code": "SB",
    "name": "Solomon Islands",
    "region": "East Asia and Pacific"
  },
  "sector": null,
  "lendingInstrument": "Investment Project Financing",
  "commitmentUsd": 20200000.0,
  "approvedOn": "2024-10-15",
  "closingDate": "2030-09-30",
  "status": "Active",
  "openToday": true,
  "tracked": true,
  "implementingAgency": null,
  "procurement": {
    "packages": {
      "active": 48,
      "finished": 26,
      "stale": 3,
      "replaced": 0
    },
    "bidding": 4
  },
  "isr": null,
  "documents": [ ... ],      (every published document: see the example after this one)
  "documentCount": 14,
  "documentsComplete": true,,
  "projectUrl": "https://projects.worldbank.org/en/projects-operations/project-detail/P181295"
}
```

The `documents` of `GET /projects/P176429` (read from the live World Bank API on 2026-11-25; 2 of the 40 documents, long titles and links shortened):

```json
{
  "projectId": "P176429",
  "documents": [
    {
      "docId": "40128614",
      "type": "Procurement Plan",
      "title": "Bangladesh - SOUTH ASIA- P176429- Chattogram Water Supply Improvement ...",
      "date": "2026-09-22",
      "pdfUrl": "https://documents.worldbank.org/curated/en/099092226030015404/pdf/P176429-b...",
      "textUrl": "https://documents.worldbank.org/curated/en/099092226030015404/text/P176429-...",
      "pageUrl": "http://documents.worldbank.org/curated/en/099092226030015404",
      "held": false
    },
    {
      "docId": "34431501",
      "type": "Project Appraisal Document",
      "title": "Bangladesh - Chattogram Water Supply Improvement Project...",
      "date": "2024-11-25",
      "pdfUrl": "https://documents.worldbank.org/curated/en/099120224134023035/pdf/BOSIB-b07...",
      "textUrl": "https://documents.worldbank.org/curated/en/099120224134023035/text/BOSIB-b0...",
      "pageUrl": "http://documents.worldbank.org/curated/en/099120224134023035",
      "held": false
    },
    "..."
  ],
  "documentCount": 40,
  "documentsByType": {
    "Procurement Plan": 11,
    "Disbursement Letter": 4,
    "Environmental and Social Review Summary": 4,
    "Implementation Status and Results Report": 4,
    "...": "..."
  },
  "documentsComplete": true
}
```

Add **`?include=packages`** for every package with its forecast (the same package shape as
`/monitoring/projects/{id}`) and `procurement.packagesWithWarnings`. It is off by default because a forecast is
computed for each active package. Excerpt of `GET /projects/P181295?include=packages` (77 packages in the full answer):

```json
{
  "projectId": "P181295",
  "procurement": {
    "packages": {
      "active": 48,
      "finished": 26,
      "stale": 3,
      "replaced": 0
    },
    "bidding": 4,
    "packagesWithWarnings": 11
  },
  "packageList": [
    {
      "packageId": "P181295/SB-HCC-458890-CS-CDS",
      "projectId": "P181295",
      "description": "Resident Works Supervisor [PIU-based, Noro-Munda]",
      "procGroup": "CS",
      "methodCode": "CDS",
      "status": "active",
      "phase": "bidding",
      "reason": "no award yet, open 581 days (limit 683)",
      "ageDays": 581,
      "tenderStart": "2025-04-18",
      "awardDate": null,
      "lastNotice": "2025-04-18",
      "contractEnd": null,
      "forecast": {
        "asOf": "2026-11-20",
        "stages": [
          {
            "stage": "bidding",
            "start": "2025-04-18",
            "status": "in progress",
            "elapsedDays": 581
          },
          "\u2026"
        ],
        "warnings": [
          {
            "kind": "slow",
            "text": "Open 581 days: slower already than 9 in 10 comparable tenders (all CS, n=966; 1 in 10 took over 356 days)."
          }
        ],
        "award": {
          "medianDays": 98,
          "p90Days": 590,
          "date": "2027-02-26",
          "\u2026": "\u2026"
        },
        "\u2026": "\u2026"
      },
      "warnings": [
        "slow"
      ]
    },
    "\u2026 76 more"
  ]
}
```

### `GET /projects/{project_id}/documents`

**Every document the World Bank has published for the project**, not only the reports we hold: procurement plans, the appraisal document,
agreements, environmental and social plans, disbursement letters, audits, status and completion reports. Each has its type, date, title, a PDF link,
a plain-text link and a link to its page on the World Bank site. `held` says whether we also hold the document (our search and answers can use it).

The list is read from the World Bank's public documents API when you ask and kept for up to an hour (`fetchedAt`); nothing is downloaded or stored.
If the World Bank cannot be reached you still get an answer: the documents we hold, with `complete: false`. Newest first.

<!-- api:generated GET /projects/{project_id}/documents -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | World Bank project id, e.g. P176429 |
| `type` | query | string or null | no | Only documents of this type, e.g. Procurement Plan (any case; the names are the keys of byType) |
| `limit` | query | integer | no, default `100` | Page size |
| `offset` | query | integer | no, default `0` | How many documents to skip |

<!-- /api:generated -->

Example, `GET /projects/P176429/documents?limit=2` (read from the live World Bank API on 2026-11-25; the long title and the list are shortened):

```json
{
  "projectId": "P176429",
  "total": 40,
  "limit": 2,
  "offset": 0,
  "heldCount": 1,
  "byType": {
    "Procurement Plan": 11,
    "Disbursement Letter": 4,
    "Environmental and Social Review Summary": 4,
    "Implementation Status and Results Report": 4,
    "\u2026": "\u2026 12 more types"
  },
  "complete": true,
  "source": "World Bank documents API",
  "fetchedAt": "2026-11-25T04:27:22+00:00",
  "documents": [
    {
      "docId": "40139387",
      "type": "Project Agreement",
      "title": "Official Documents- Project Agreement with Chattogram Water Supply and Sewerage Authority (CWASA) \u2026",
      "date": "2026-11-04",
      "pdfUrl": "https://documents.worldbank.org/curated/en/099111626091061851/pdf/P176429-395d1cd8-dbaa-423d-b9d2-a413f398fea8.pdf",
      "textUrl": "https://documents.worldbank.org/curated/en/099111626091061851/text/P176429-395d1cd8-dbaa-423d-b9d2-a413f398fea8.txt",
      "pageUrl": "http://documents.worldbank.org/curated/en/099111626091061851",
      "held": false
    },
    "\u2026"
  ]
}
```

Use `type=Procurement Plan` (any case; the names are the keys of `byType`) to list one kind. `byType` always counts the whole project. An unknown
project id gives 404. Verified against the live World Bank API for P176429 (40 documents, 11 procurement plans, we hold 1), against an unknown id (404) and
with the World Bank unreachable (the held documents, `complete: false`).

### What the fields mean

- **`approvedOn`** is the board approval date, the nearest thing to a start date; there is no effectiveness date in the
  data. **`closingDate`** is the planned closing date with extensions, not the actual end of a closed project. Either is
  `null` when the World Bank gave none.
- **`status`** is the World Bank's own word and can lag: most projects in the data say `"Active"` with a closing date
  already past. Use **`openToday`** (the closing date has not passed) to know whether a project is still running.
- **`tracked`** is true when the project has packages with active procurement: the set the Monitoring screens show.
- **`packages` / `procurement.packages`** count a project's procurement packages by status: `active`, `finished`,
  `stale` (open far longer than comparable tenders) and `replaced` (re-issued). The list carries them as `packages`;
  the single project carries them under `procurement`.
- **`documents`** are every document the World Bank has published for the project, newest first, with the ones we hold marked `held: true` (and our own project
  photos and videos). `pdfUrl`, `textUrl` and `pageUrl` are links on the World Bank documents site; each is `null` when there is none. `documentsComplete` is false when the
  World Bank could not be reached and only the documents we hold are listed; `documentCount` and `documentsByType` summarise the list. **`projectUrl`** is the project's page on the World Bank site; its
  procurement tab lists the notices.
- **`country`** has the code, the World Bank's name for it (e.g. `"Republic of Kenya"`) and its region; `name` and
  `region` are `null` for a code the data has no country for.
