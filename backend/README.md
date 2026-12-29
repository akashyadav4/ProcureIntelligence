# PRISM backend

A read API over the gold tables that `databricks/` builds from the public data model.

```text
Databricks gold ── sync ──> local DuckDB file ──> API (/v1)
```

## Try it without Databricks

From the top folder, with Python 3.11 or later:

```sh
python run.py setup     # backend/.env with an admin password, and the packages
python run.py up        # http://127.0.0.1:8100/docs; a first run loads the sample in backend/sample (P156634)
python run.py up --gateway   # with the company AI gateway (settings: backend/.env.company)
python run.py sample    # load the sample again, after pulling new sample data
```

## Run against Databricks

```sh
python -m venv .venv && .venv/bin/pip install -r requirements.lock
cp .env.example .env          # fill it in, then load it into your shell: set -a; . ./.env; set +a
export PYTHONPATH=src
.venv/bin/python -m procintel.datasource.sync            # dry run: checks the contract
.venv/bin/python -m procintel.datasource.sync --apply    # copy the data
.venv/bin/uvicorn procintel.api.app:app --port 8000      # API documentation at /docs
```

Tests: `.venv/bin/python -m pytest -q`

## Endpoints

| Endpoint | Who |
|---|---|
| `GET /v1/health` | open |
| `/v1/auth/...` sign-in, sign-up, accounts | open; accounts: admin |
| `GET /v1/projects`, `GET /v1/projects/{id}` | planner |
| Endpoints listed in `api/routes/pending.py` | planner; answer **501** `not_available` |

Endpoints for upload, ingestion, pipeline, jobs, debugging and settings were removed: Databricks does that work now.
The admin portal still calls them and will be updated later.

## Add a table

1. Build it in `databricks/` (gold).
2. Describe it in `contracts/serving/v1/`.
3. Write its route, and remove its line from `api/routes/pending.py`.

## Portfolio and geospatial

| Endpoint | What it returns |
|---|---|
| `GET /v1/portfolio?view=ttl` or `contract_manager` | Projects, activities, contracts, planned and actual milestones, warnings, disbursement against plan, six months of history |
| `GET /v1/geospatial` | Totals, country counts, clusters, legend and filter values for one set of filters, custom `rules`, `bounds`, `asOf` and presets |
| `GET /v1/geospatial/records?type=packages` | The full records behind those totals, a page at a time: same filters, `limit` up to 200 and `offset` |
| `GET /v1/geospatial/projects/{id}/implementation` | One project: areas, works, reported progress, results per report, future plan. `?asOf=` and `?compareTo=` take a date |
| `GET /v1/geospatial/data` | The data loaded and the project's documents; `?q=` searches |
| `POST /v1/geospatial/data` | Add your own csv, json, geojson, txt, md or pdf, or a link. Private to you. `DELETE .../{id}` removes it |
| `POST /v1/geospatial/ask` | The map agent. It works with fixed rules, not a language model, and answers only from loaded records |
| `GET /v1/assignments/{user}`, `PUT /v1/assignments/{user}/{project or contract}` | Admin only |

Milestones, results, ratings and progress are read from public procurement plans, progress reports and restructuring
papers. Each record names its document (`evidenceId`, listed under `documents`). What no public source holds is null and
listed under `coverage`: contract amendments, progress per contract, exact work sites, owners.

A milestone is `overdue` when it was already late in the newest public plan (`asOf`), and `due_since_plan` when its date
passed after that plan came out, so its state is not known. Links are fetched only from `PROCINTEL_SOURCE_HOSTS`.

Anything no loaded source holds is `null` and listed under `coverage`. A user sees a project in the TTL view when their
username is a team lead's email or an admin assigned it; `?projectId=` looks at any project. The sample carries made-up
team leads (`team.lead.a@example.com`). After pulling this change, run `python run.py sample` again.

The sync works out the map's tables (`map_*`, see `geospatial/index.py`) after copying the data. A store synced by an older
version has none: the map answers 503 until the next sync.

## Chat

`/v1/assistant/conversations`, its `messages` (a stream), `feedback`, and `/v1/evidence/{claim_id}` follow the v0.5 contract.
`setup` and `up` write three lines to `backend/.env`, with Groq's address and model filled in for testing with public data:
add a key in `PROCINTEL_GATEWAY_TOKEN` and restart. The company gateway has its own file, `backend/.env.company`, made and
read by `up --gateway`. Without a model the chats can be listed and started, and a question returns an error event.

The model picks from fixed lookups on the gold tables (`src/procintel/chat/lookups.py`); it writes no queries. An answer that
cites none of them is returned as `no_answer`. Its figures are not checked one by one. The contents of documents are not
loaded, only their titles. Set `PROCINTEL_CHAT_TOOLS=off` for a model that cannot call tools.

## Packages, documents, search and briefs

| Calls | What the loaded data gives | What it does not |
|---|---|---|
| `/v1/packages/{id}` with `timeline`, `actions`, `risks-and-lessons`, `map`; `/v1/projects/{id}/package-timelines` | Notices, contracts, planned and actual plan dates, rule warnings, packages of the same method or category, project locations | No forecast, lessons, findings or actions; no site of a package itself. Predicted values are null |
| `/v1/documents`, `/v1/files` | Titles, types and links of the public documents; your own tags, plan links and uploads | Document contents. Passages are only the quotes the data holds |
| `/v1/search`, `/v1/search/answer` | Word search over projects, contracts, documents, suppliers, people, countries; the answer uses the chat model | No lessons, no meaning-based search, no `practice` or `language` filter |
| `/v1/briefs` with reviews, sign-off, export, versions | The plan's own sections; a signed version never changes and its plan is read only | No risk, forecast, milestones or evidence in the brief |

A review is answered by the named PRISM account signed in as itself, and signing needs every review approved. With the
shared token or sign-in off there is one user for everybody, so a brief cannot be signed there. `GET /v1/experts` is still
empty, so the screens have nobody to pick as reviewer.

## My Workspace

`python run.py sample` also adds example plans, notes, tasks, saved items and an assigned project for the shared token and
the first admin, so that the calls below have something to show. A user who already has items is left alone, and a sync of
real data adds none.

Plans, notes, tasks, saved items, data views, comparisons, teams and extensions under `/v1/workspace`, plus `/v1/risk`,
`/v1/experts`, `/v1/exports/{id}` and the short form of `/v1/projects`. All need the planner role; `/docs` lists each call.

What a user saves is kept in `app.duckdb`, is private to that user and is never changed by a data sync. The bearer token
is one user, `api-token`, so everyone using it sees the same saved items.

Where no data or rules exist, the answer says so in `unavailable` (`[{"item", "reason"}]`) with empty or `null` values:

| Not available | Calls |
|---|---|
| Risk scores, recommended actions | `/risk`, plan `risks`, `recommendations` |
| Lessons, wording suggestions, experts | plan `lessons`, `suggestions`, `/experts` |
| Plan and draft checks (recorded as `failed`) | `plan-check`, `draft-check` |
| Reference prices, bidder numbers, debarment | plan `market` |
| Suggested method, templates, checklists | plan `methods`, `sections` |
| Reading or checking an extension, team sharing | `extensions` |
| PDF and XLSX export (DOCX works) | plan `export` |

The plan steps compare with the loaded projects of the plan's country, so with one project they are a thin record of past
cases, not a forecast. Errors are `application/problem+json`; editing a plan or its text needs `If-Match` with the `ETag`.

## Logs and the company gateway

`up` prints the address and the admin login, then shows the log live in the same terminal. Ctrl+C leaves the log and the
API keeps running; `--no-logs` skips it.

`up --gateway` writes `backend/.env.company` on its first run and, once that is filled in, sends one test request through
the gateway. It starts only if that works. Only the chat uses a model; embeddings are not set up.
