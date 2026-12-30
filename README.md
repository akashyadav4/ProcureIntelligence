# PRISM

PRISM helps World Bank procurement teams plan their purchases. It shows how long similar purchases took, what went wrong in past
projects, and what to watch out for. Every answer points to the record it came from. PRISM suggests; it never decides for you.

[Live demo](https://procureintelligence.vercel.app/) · [Documents](docs/README.md)

> **Changed:** the backend was rebuilt on the new data model ([backend/README.md](backend/README.md), [databricks/README.md](databricks/README.md)).
> `run.py` starts the backend and the web app; the admin app is not started and needs updating. The install scripts, `compose.yaml`, `scripts/` and the
> sections below "Run it on your computer" still describe the earlier version.

## Run it on your computer

This starts the backend API and the web app with the sample project (P156634). You need Python 3.11 or newer, Git, and for
the web app Node.js 22.13 or later; Databricks and Docker are not needed. It is plain Python, so it works where shell scripts are blocked.

```sh
git clone https://github.com/akashyadav4/ProcureIntelligence.git    # first time; later: git pull
cd ProcureIntelligence
python run.py up        # first run: installs the packages, loads the sample data, starts the API and the web app
```

(If `python` is not found, try `python3`, or on Windows `py`.)

The sample is loaded only when there is no data yet, so later runs keep what you have, including data copied from
Databricks with `python run.py sync`. After pulling new sample data, load it with `python run.py sample`.

`up` prints the web app's address, the API's, your username and password, the API token with a request you can paste, and
whether data is loaded, then shows both logs live in the same terminal (`api |` and `web |`). Ctrl+C leaves the logs and
both keep running; `up --no-logs` skips them. The first `up` installs the web app's packages. `up --api-only` leaves the web
app out.

- Web app: http://127.0.0.1:3000 (the next free port if that one is taken; `up` prints it). It talks to your own API.
- API documentation: http://127.0.0.1:8100/docs
- Sign in: user `admin`; the password is also in `backend/.env` (`PROCINTEL_ADMIN_PASSWORD`).
- The portfolio view is empty until something is assigned to you. To look at the sample project, add `projectId=P156634`.

| Command | What it does |
|---|---|
| `python run.py status` | What is running |
| `python run.py logs` / `logs --follow` | The last log lines / the live logs |
| `python run.py password` | Show the admin login again |
| `python run.py down` | Stop both |

### The AI model (chat)

**Testing.** `python run.py setup` writes these lines to `backend/.env`. Add your key, then `python run.py down` and `up`:

```sh
PROCINTEL_GATEWAY_TOKEN=
PROCINTEL_GATEWAY_CHAT_URL=https://api.groq.com/openai/v1/chat/completions
PROCINTEL_GATEWAY_LLM_MODEL=openai/gpt-oss-120b
```

A Groq key works as is; change the other two lines for another provider. Groq is a public service, so use it with public
data only. Its free limit is about two questions a minute.

**The company gateway.** `python run.py up --gateway` writes `backend/.env.company` with every company setting empty
([what each one is](backend/.env.company.example)) and says which to fill in. Run it again: it sends one test request and
starts only if the gateway answers. The model lines in `backend/.env` are not used then.

Never commit `backend/.env` or `backend/.env.company`.

### Calling the API from your own code

A frontend signs in with `POST /v1/auth/login` and uses the session cookie; forward its calls through its own address, as
the backend does not accept cookies from another one. Scripts can use the API token instead: `up` makes a random one the
first time, keeps it in `backend/.env` (`PROCINTEL_API_TOKEN`) and prints it; send it as `Authorization: Bearer <token>`.
It acts as a planner, so it cannot manage users or assignments, and signed-in users work as before. To change it, delete
that line and restart. Never put it in browser code.

## What is in this repository

| Folder | What it is |
|---|---|
| [`frontend/`](frontend/) | The app people use: planning, evidence, answers ([README](frontend/README.md)) |
| [`backend/`](backend/) | The engine behind it: World Bank data, forecasts, cited answers ([README](backend/README.md)) |
| [`admin/`](admin/) | The admin page: models, data, accounts, quality checks ([README](admin/README.md)) |
| [`scripts/`](scripts/) | Start everything on one computer ([README](scripts/README.md)) |
| [`docs/`](docs/) | Shared documents: architecture, data, samples ([README](docs/README.md)) |

## For developers

Each app can also run on its own:

```sh
cd frontend && npm ci && npm run dev                                 # http://localhost:3000, uses the hosted demo unless PROCINTEL_API_URL is set (frontend/.env.example)
cd admin && npm ci && API_URL=http://127.0.0.1:8100 npm run dev      # http://localhost:3100, needs a running backend
cd backend && python3.13 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt && PYTHONPATH=src .venv/bin/python -m pytest -q tests
```

Work on a branch and open a pull request into `dev`. `dev` is merged into `main` when it is ready. Never commit secrets: `backend/.env`
and `frontend/.env.local` stay on your computer.

Packages are fixed: the lock files say exactly what gets installed, and `packages.approved.txt` lists all of it. When a change
touches packages, run `python scripts/check_packages.py` to see what was added, removed or upgraded, and
`python scripts/check_packages.py --update` to approve it. Try a new package wherever PRISM has to run first: a company
package server may not have it.

## How PRISM fits together

```
World Bank sources ──► backend: ingest ──► data model ──► forecasts · risk flags · cited answers ──► API ──► frontend
(projects, notices,         (raw, then          (projects, packages,    (with evidence for every           (planning, review)
 contract awards, ICRs)      cleaned)            contracts, suppliers)    claim)
```

The full end-state design is in [docs/architecture/](docs/architecture/) and
[backend/docs/data/](backend/docs/data/).

