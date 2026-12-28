# PRISM backend

A read API over the gold tables that `databricks/` builds from the public data model.

```text
Databricks gold ── sync ──> local DuckDB file ──> API (/v1)
```

## Try it without Databricks

From the top folder, with Python 3.11 or later:

```sh
python run.py setup     # backend/.env with an admin password, and the packages
python run.py sample    # the one-project sample in backend/sample (P156634)
python run.py up        # http://127.0.0.1:8100/docs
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
