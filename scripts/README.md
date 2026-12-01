# Scripts

Four scripts that start the whole project on one machine: the backend API, the decision model, and with `--full` the admin app and
the frontend. Run them **from the repository root**. Each exists twice, with the same commands: `.sh` for macOS, Linux and WSL,
`.ps1` for Windows PowerShell.

| Script | Runs the project | Use it when |
|---|---|---|
| `stack.sh` / `stack.ps1` | In **Docker** containers (`backend/compose.yaml`, and the root `compose.yaml` for `--full`) | Docker is available. Closest to production: Postgres, Qdrant, a separate worker |
| `native.sh` / `native.ps1` | As **plain programs**, no Docker (DuckDB files, jobs inside the API) | Docker is not allowed, or for a one-person demo |

Guides: [backend/docs/local-stack.md](../backend/docs/local-stack.md) (Docker), [backend/docs/no-docker.md](../backend/docs/no-docker.md) (no Docker).

## What each command does

| Command | `stack` (Docker) | `native` (no Docker) |
|---|---|---|
| `setup [--full]` | not needed | Creates the Python environment and installs the backend's packages; downloads the llama.cpp runtime and the decision model (Laya) into `.native/`; with `--full` builds the admin app and the frontend (needs Node.js) |
| `up [--full]` | Writes `backend/.env` on the first run, builds the images, starts the containers, waits until the API answers. `--full` adds the admin app and the frontend | Writes `backend/.env` on the first run, starts the decision model, the API and with `--full` the two web apps as background programs, waits until the API answers |
| `intake on\|off\|status` | Switches **data intake** (the build from the live World Bank APIs). `on` before any build has finished queues the first build | Same |
| `status` | Containers and API health | The four programs (running or not) and API health |
| `logs [name]` | Follows the container logs (`api`, `worker`, `laya`, `admin`, `frontend`, ...) | Shows the program's log in `.native/logs/` (`api`, `laya`, `admin`, `frontend`) |
| `down` | Stops the containers; the data stays in the Docker volumes | Stops the programs; the data stays in `backend/data/` |

`stack` takes `--full` only on `up` (`-Full` in PowerShell); the later commands act on whichever stack is running. `native` takes it on
`setup` and `up`: set it up and start it the same way.

## What they create

| File or folder | By | What it is |
|---|---|---|
| `backend/.env` | both, on the first `up` | Copied from `backend/.env.stack.example` with a generated admin password and API token. Settings for the model APIs go here or in the admin app. Git-ignored: keep it private |
| `.native/` | `native` | Downloads (`bin/`, `models/`), process ids (`run/`), logs (`logs/`). Git-ignored |
| `backend/data/` | `native` | The DuckDB data files. Delete the folder to start from nothing |
| Docker volumes | `stack` | The Postgres, Qdrant and decision-model data; `docker compose down -v` deletes them |

## Ports

| Program | Default | Change it with |
|---|---|---|
| API | 8100 | `native`: `PRISM_API_PORT` (`stack` always uses 8100) |
| Admin app | 3100 | `PRISM_ADMIN_PORT` |
| Frontend | 3000 | `PRISM_FRONTEND_PORT` |
| Decision model | 8092 (`native` only) | `PRISM_LAYA_PORT` |

Set them in the environment (or, for `stack`, in `backend/.env`).

## A typical first run

1. Docker: `scripts/stack.sh up --full`. No Docker: `scripts/native.sh setup --full`, then `scripts/native.sh up --full`.
2. Open the admin app (http://localhost:3100), sign in with the admin user and password in `backend/.env`.
3. Settings, Models: set the answer model, the judge and the embedding model, then switch data intake on (or `intake on`).

On Windows, if PowerShell refuses to run a script: `powershell -ExecutionPolicy Bypass -File scripts\native.ps1 up -Full`.
