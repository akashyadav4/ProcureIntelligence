# PRISM

**Procurement Risk, Intelligence & Strategic Management.** PRISM gives World Bank procurement specialists and task
team leaders evidence-based, cited answers on timelines, risks and lessons, drawn from World Bank procurement
records and project reports. It recommends; it never acts on its own, and every answer points to the record it
comes from.

[Live demo](https://procureintelligence.vercel.app/) · [Documents](docs/README.md)

## What is in this repository

| Folder | What it is | Start here |
|---|---|---|
| [`frontend/`](frontend/) | The web app (Next.js): product overview, package planning, evidence review | [frontend/README.md](frontend/README.md) |
| [`backend/`](backend/) | The data layer and API (Python, FastAPI): World Bank data ingestion, the data model, forecasts, cited answers, evaluation | [backend/README.md](backend/README.md) |
| [`admin/`](admin/) | The operator's web app for the backend (Next.js): data pipeline, models and settings, evaluation, accounts, and the pipeline Debugging tab | [admin/README.md](admin/README.md) |
| [`docs/`](docs/) | Shared documents: architecture, data inventory, sample reports, decks | [docs/README.md](docs/README.md) |

The apps are independent: each has its own dependencies, tests and setup, and they talk to the backend only over
HTTP.

## Quick start

Frontend (Node.js 20.9 or later):

```sh
cd frontend
npm ci
npm run dev            # http://localhost:3000
```

Backend, the easy way on macOS, Windows and Linux (needs Docker, plus an API for the answer, embedding and judge
models; what to install is in [backend/docs/local-stack.md](backend/docs/local-stack.md)):

```sh
cd backend
scripts/stack.sh up        # macOS, Linux, WSL      (Windows PowerShell: scripts\stack.ps1 up)
```

Add `--full` (`-Full` in PowerShell) to run the admin app (http://localhost:3100) and the frontend (http://localhost:3000) in
containers too, all connected. The first run writes `backend/.env`; set the answer, judge and embedding models in the admin app
(Settings, Models) before switching data intake on. The API is at http://127.0.0.1:8100. A new install starts with data intake **off** and no data: switch intake on (admin app, Data
page, or `scripts/stack.sh intake on`) and the backend builds its data from the live World Bank APIs.

Backend and apps **without Docker** (company machines where it is not allowed; Windows, WSL, Linux, macOS), as plain programs:

```sh
backend/scripts/native.sh setup --full && backend/scripts/native.sh up --full     # Windows: backend\scripts\native.ps1 setup -Full ; ... up -Full
```

What to install and how it goes: [backend/docs/no-docker.md](backend/docs/no-docker.md).

Backend only, by hand (Python 3.13; the data, models and running the API are in the backend README):

```sh
cd backend
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
PYTHONPATH=src .venv/bin/python -m pytest -q tests
```

Admin app (Node.js 20.9 or later; needs a running backend; with the Docker stack use `API_URL=http://127.0.0.1:8100`):

```sh
cd admin
npm ci
API_URL=http://127.0.0.1:8000 npm run dev   # http://localhost:3100
```

## How PRISM fits together

```
World Bank sources ──► backend: ingest ──► data model ──► forecasts · risk flags · cited answers ──► API ──► frontend
(projects, notices,         (raw, then          (projects, packages,    (with evidence for every           (planning, review)
 contract awards, ICRs)      cleaned)            contracts, suppliers)    claim)
```

The full end-state design is in [docs/architecture/](docs/architecture/) and
[backend/docs/data/](backend/docs/data/).

## Working in this repository

- Work on a branch and open a pull request into `dev`. `dev` is merged into `main` when it is ready.
- Keep app-specific files inside their app folder; shared documents go in `docs/`.
- Never commit secrets: copy `backend/.env.example` to `backend/.env` for local settings.
