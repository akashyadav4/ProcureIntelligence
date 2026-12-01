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
| [`scripts/`](scripts/) | Start the whole project on one machine: `stack` (Docker) and `native` (no Docker), each for macOS/Linux/WSL (`.sh`) and Windows PowerShell (`.ps1`) | [Quick start](#quick-start) |
| [`docs/`](docs/) | Shared documents: architecture, data inventory, sample reports, decks | [docs/README.md](docs/README.md) |

The apps are independent: each has its own dependencies, tests and setup, and they talk to the backend only over
HTTP. `compose.yaml` at the root runs all of them in containers.

## Quick start

**One line** (downloads the project into `~/prism`, no Git needed, and starts everything; with Docker if it is installed and running,
otherwise without Docker, which needs Python 3.13 and Node.js 20.9+):

```sh
curl -fsSL https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.sh | bash          # macOS, Linux, WSL
irm https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.ps1 | iex                  # Windows PowerShell
```

Prefer to read it first? Download `install.sh` / `install.ps1` from this repository's root, read it, and run it. Options (folder,
branch, Docker or not, backend only) are at the top of each file. Then continue with
[after it starts](scripts/README.md#after-it-starts-the-same-for-all-four). Or run the scripts yourself, step by step:

The whole project (the API, the decision model, the admin app and the frontend) runs on your machine one of two ways. Both
work on macOS, Windows and Linux, and both need access to three model APIs (answer, embedding, judge) that you set in the admin app.

| | With Docker | Without Docker (company machines where it is not allowed) |
|---|---|---|
| Install first | Docker (Docker Desktop with WSL 2 on Windows) | Python 3.13, Node.js 20.9+ |
| macOS, Linux, WSL | `scripts/stack.sh up --full` | `scripts/native.sh setup --full` then `scripts/native.sh up --full` |
| Windows PowerShell | `scripts\stack.ps1 up -Full` | `scripts\native.ps1 setup -Full` then `scripts\native.ps1 up -Full` |
| Step by step | [macOS, Linux, WSL](scripts/README.md#1-docker-on-macos-linux-or-wsl) · [Windows](scripts/README.md#2-docker-on-windows-powershell) | [macOS, Linux, WSL](scripts/README.md#3-no-docker-on-macos-linux-or-wsl) · [Windows](scripts/README.md#4-no-docker-on-windows-powershell) |
| More detail | [backend/docs/local-stack.md](backend/docs/local-stack.md) | [backend/docs/no-docker.md](backend/docs/no-docker.md) |

Run the scripts from the repository root. Leave out `--full` / `-Full` to start only the backend (the API and its supporting services).

**After it starts** ([step by step: sign in, set the models, switch intake on](scripts/README.md#after-it-starts-the-same-for-all-four))

| What | Where |
|---|---|
| Frontend | http://localhost:3000 |
| Admin app | http://localhost:3100 (sign in with the admin user and password the script wrote to `backend/.env`) |
| API | http://127.0.0.1:8100 (documentation at `/docs`) |

1. In the admin app, **Settings, Models**: set the answer model, the judge and the **embedding model** (use *Test this model* on each).
   Set the embedding model before step 2: once passages are embedded it is locked to what the stored vectors were made with.
2. **Data page**: switch data intake on (or `scripts/stack.sh intake on`, `scripts/native.sh intake on`). A new install starts with
   intake **off** and no data; switching it on builds the data from the live World Bank APIs, and the Jobs page shows progress.
   For a quick first try set `PROCINTEL_FIRST_BUILD_ICRS=20` in `backend/.env` before switching on (default 120 reports).
3. Stop with `scripts/stack.sh down` or `scripts/native.sh down`; the data stays.

Other commands, the same in both scripts: `intake on|off|status`, `status`, `logs [name]`.

**Working on one app on its own**

```sh
# Frontend (Node.js 20.9 or later); it uses the hosted demo backend unless PROCINTEL_API_URL is set (see frontend/.env.example)
cd frontend && npm ci && npm run dev                      # http://localhost:3000

# Admin app (needs a running backend)
cd admin && npm ci && API_URL=http://127.0.0.1:8100 npm run dev   # http://localhost:3100

# Backend by hand (Python 3.13); building the data, the models and running the API are in backend/README.md
cd backend && python3.13 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt
PYTHONPATH=src .venv/bin/python -m pytest -q tests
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
- Never commit secrets: `backend/.env` (written by the scripts, or copied from `backend/.env.example`) and `frontend/.env.local` stay local.
