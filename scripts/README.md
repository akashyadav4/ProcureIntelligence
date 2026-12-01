# Scripts

**Jump to**

- [One-line install](#one-line-install) (`curl ... | bash` / `irm ... | iex`)
- How to run it, step by step:
  [1. Docker on macOS, Linux or WSL](#1-docker-on-macos-linux-or-wsl) ·
  [2. Docker on Windows](#2-docker-on-windows-powershell) ·
  [3. No Docker on macOS, Linux or WSL](#3-no-docker-on-macos-linux-or-wsl) ·
  [4. No Docker on Windows](#4-no-docker-on-windows-powershell)
- [After it starts: sign in, set the models, switch intake on](#after-it-starts-the-same-for-all-four)
- [What each command does](#what-each-command-does) · [What they create](#what-they-create) · [Ports](#ports)

Four scripts that start the whole project on one machine: the backend API, the decision model, and with `--full` the admin app and
the frontend. Run them **from the repository root**. Each exists twice, with the same commands: `.sh` for macOS, Linux and WSL,
`.ps1` for Windows PowerShell.

| Script | Runs the project | Use it when |
|---|---|---|
| `stack.sh` / `stack.ps1` | In **Docker** containers (`backend/compose.yaml`, and the root `compose.yaml` for `--full`) | Docker is available. Closest to production: Postgres, Qdrant, a separate worker |
| `native.sh` / `native.ps1` | As **plain programs**, no Docker (DuckDB files, jobs inside the API) | Docker is not allowed, or for a one-person demo |

Guides: [backend/docs/local-stack.md](../backend/docs/local-stack.md) (Docker), [backend/docs/no-docker.md](../backend/docs/no-docker.md) (no Docker).

## One-line install

`install.sh` and `install.ps1` at the repository root download the project (no Git needed) into `~/prism` and start it **fully local, no
containers** (the `native` scripts; needs Python 3.13 and Node.js 20.9+). To use Docker instead, set `PRISM_MODE=docker` (the `stack` scripts).

```sh
curl -fsSL https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.sh | bash     # macOS, Linux, WSL
irm https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.ps1 | iex             # Windows PowerShell
```

Settings, all optional, set in the environment before the command: `PRISM_DIR` (where to put it), `PRISM_REF` (a branch or tag; `dev` for the
newest), `PRISM_MODE` (`native` is the default; `docker`, or `auto` to use Docker when it is installed and running), `PRISM_FULL=0` (backend only), `PRISM_START=0` (only download and print the command).
In PowerShell: `$env:PRISM_MODE = "native"` first. Running it again in the same folder updates the files and keeps your `backend/.env` and data.
Want to read it before running? Download it, open it, then run it.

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

## How to run it locally, step by step

Pick the section for your machine. All four end the same way: [After it starts](#after-it-starts-the-same-for-all-four).

### 1. Docker, on macOS, Linux or WSL

**You need:** Git, and Docker with the Compose plugin: Docker Desktop, or Colima (`brew install colima docker docker-compose`, then
`colima start --cpu 4 --memory 6 --disk 60`), or Docker Engine on Linux. Give Docker at least 6 GB of memory and 20 GB of disk.
Check it works: `docker run --rm hello-world` and `docker compose version`.

```sh
git clone <the repository> && cd <it> && git checkout dev
scripts/stack.sh up --full
```

- The first run copies `backend/.env.stack.example` to `backend/.env` and writes an admin password and an API token into it.
- It builds the images (several minutes the first time), starts Postgres, Qdrant, the API, a worker, the decision model, the admin app
  and the frontend, downloads the decision model (0.45 GB) once, and waits until the API answers.
- At the end it prints the three addresses and where the password is: `grep PROCINTEL_ADMIN_PASSWORD backend/.env`.
- If the script is not executable: `bash scripts/stack.sh up --full`.
- Leave out `--full` to start only the backend; then there is no admin app or frontend.

Check: `scripts/stack.sh status`. Logs: `scripts/stack.sh logs api` (also `worker`, `laya`, `admin`, `frontend`).
Stop: `scripts/stack.sh down` (the data stays). Start again: `scripts/stack.sh up --full`.
Start from nothing: `docker compose --env-file backend/.env down -v` from the repository root (this deletes all built data).
A port is taken: set `PRISM_FRONTEND_PORT` or `PRISM_ADMIN_PORT` in `backend/.env` and run `up --full` again.

### 2. Docker, on Windows (PowerShell)

**You need:** Git, and Docker Desktop with the **WSL 2 backend** (it offers to turn WSL 2 on; virtualization must be enabled in the
BIOS). Keep the repository inside the WSL file system if file access is slow. Check: `docker run --rm hello-world`.

```powershell
git clone <the repository> ; cd <it> ; git checkout dev
scripts\stack.ps1 up -Full
```

It does the same as section 1. If PowerShell refuses to run the script:
`powershell -ExecutionPolicy Bypass -File scripts\stack.ps1 up -Full`. The other commands are the same with `.ps1`:
`scripts\stack.ps1 status`, `logs api`, `intake on`, `down`. The password: `Select-String PROCINTEL_ADMIN_PASSWORD backend\.env`.
Alternatively run the `.sh` script from a WSL terminal (section 1).

### 3. No Docker, on macOS, Linux or WSL

**You need:** Git, curl, **Python 3.13** and, for `--full`, **Node.js 20.9 or later**. Check: `python3.13 --version`, `node -v`.
About 3 GB of disk and 4 GB of free memory; no GPU. The machine must reach pypi.org, registry.npmjs.org, github.com and huggingface.co.

```sh
git clone <the repository> && cd <it> && git checkout dev
scripts/native.sh setup --full      # once: a few minutes to a quarter of an hour
scripts/native.sh up --full
```

- `setup` creates `backend/.venv` and installs the backend's packages, downloads the llama.cpp runtime and the decision model into
  `.native/` (unless `llama-server` is already on your PATH), and builds the admin app and the frontend. Run it again any time: it
  skips what is done. The first build of each web app can stop once with a Next.js security reminder; the script runs it again.
- `up` writes `backend/.env` on the first run (admin password and API token), starts the decision model, the API, the admin app and
  the frontend as background programs, and waits until the API answers.
- Without `--full` only the API and the decision model run, and Node is not needed.

Check: `scripts/native.sh status`. Logs: `scripts/native.sh logs api` (also `laya`, `admin`, `frontend`), or the files in `.native/logs/`.
Stop: `scripts/native.sh down`. Start from nothing: stop it, then delete `backend/data/` (the built data).
A port is taken: set `PRISM_API_PORT`, `PRISM_ADMIN_PORT`, `PRISM_FRONTEND_PORT` or `PRISM_LAYA_PORT` in the environment and run `up` again.

### 4. No Docker, on Windows (PowerShell)

**You need:** Git, **Python 3.13** (python.org, choose *Install for me only*, no administrator rights, tick *Add python.exe to PATH*)
and, for `-Full`, **Node.js 20.9 or later** (the Windows zip from nodejs.org needs no installer: unzip it and add its folder to PATH).
Check: `py -3.13 --version`, `node -v`. Behind a company proxy set `HTTPS_PROXY` first. Same network access as in section 3.

```powershell
git clone <the repository> ; cd <it> ; git checkout dev
scripts\native.ps1 setup -Full      # once: a few minutes to a quarter of an hour
scripts\native.ps1 up -Full
```

It does what section 3 does. If PowerShell refuses to run the script: `powershell -ExecutionPolicy Bypass -File scripts\native.ps1 up -Full`.
Logs are in `.native\logs\`: each program has `<name>.log` and `<name>.err.log` (the API writes to `api.err.log`).
Other commands: `scripts\native.ps1 status`, `logs api`, `intake on`, `down`. If a download is blocked, the script says which one; save the
file where it names (`.native\bin` for the llama.cpp zip, `.native\models` for `Laya-Q8_0.gguf`) and run `setup` again.
Note: the PowerShell scripts were written from the shell ones and have been run only on macOS-style tooling so far; if one fails on
Windows, send the message it printed.

## After it starts (the same for all four)

| What | Where |
|---|---|
| Frontend | http://localhost:3000 |
| Admin app | http://localhost:3100 |
| API | http://127.0.0.1:8100 (documentation at `/docs`) |

1. Open the admin app and sign in as the admin user in `backend/.env` (`PROCINTEL_ADMIN_USER`, default `admin`) with its generated password.
   Nobody can sign in before an admin exists; the scripts create this one.
2. **Settings, Models:** set the answer model, the judge and the **embedding model** (each has a *Test this model* button). A hosted model needs
   only its provider's key, saved once on the same page; a server of your own needs its address. Set the embedding model before step 3: once
   passages are embedded it is locked to what the stored vectors were made with.
3. **Data page:** switch data intake on, or run `scripts/stack.sh intake on` / `scripts/native.sh intake on`. A new install starts with intake
   **off** and no data; switching it on builds the data from the live World Bank APIs. For a quick first try set `PROCINTEL_FIRST_BUILD_ICRS=20`
   in `backend/.env` before switching on (default 120 reports). Follow the progress on the admin Jobs page.
4. When the build is done the frontend shows data. `intake off` pauses a build at its next step and `intake on` continues it.
