# Scripts: run PRISM on your machine

> **Out of date:** these scripts start the earlier backend. Use `python run.py` in the top folder.

**Jump to:** [One-line install](#one-line-install) · [macOS, Linux or WSL](#macos-linux-or-wsl) · [Windows](#windows-powershell) ·
[After it starts](#after-it-starts) · [By hand, no scripts](manual.md) · [Commands](#commands) · [What gets created](#what-gets-created) · [Ports](#ports)

Scripts that start the whole project on one machine. Run them from the repository root.

| Script | Runs PRISM | Guide |
|---|---|---|
| `native.sh` (macOS, Linux, WSL) · `native.ps1` (Windows PowerShell) | **Locally, as plain programs, no containers.** The backend API with DuckDB files, and with `--full` the admin app and the frontend | **this page** |
| `stack.sh` · `stack.ps1` | In **Docker** containers | [docker.md](docker.md) |
| `../run.py` (in the top folder, next to `install.sh` and `install.ps1`) | **One Python file**, for any computer, and the one to use where shell scripts are blocked but Python runs: `python run.py setup`, then `up` (also `down`, `status`, `logs`, `password`). No AI model is started | read the top of the file |
| none | **By hand**, for a computer where scripts are not allowed (Windows, macOS, Linux) | [manual.md](manual.md) |
| `../install.sh` · `../install.ps1` | One-line installer: downloads the project and runs `native` for you | [below](#one-line-install) |

## One-line install

```sh
curl -fsSL https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.sh | bash     # macOS, Linux, WSL
irm https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.ps1 | iex             # Windows PowerShell
```

`install.sh` and `install.ps1` (at the repository root) download the project into `~/prism` (no Git needed), then run the steps below for you.
Needs Python 3.13 and Node.js 20.9+ (see the two sections below). Settings, all optional, set in the environment before the command:
`PRISM_DIR` (where to put it), `PRISM_REF` (a branch or tag; `dev` for the newest), `PRISM_FULL=0` (backend only), `PRISM_START=0` (only download and
print the command), `PRISM_MODE=docker` (use containers, see [docker.md](docker.md)). In PowerShell: `$env:PRISM_REF = "dev"` first. Running it again
in the same folder updates the files and keeps your `backend/.env` and data. Want to read it before running? Download it, open it, then run it.

## macOS, Linux or WSL

**You need:** Git, curl, **Python 3.13** and, for `--full`, **Node.js 20.9 or later**. Check: `python3.13 --version`, `node -v`.
About 4 GB of disk and 4 GB of free memory; no GPU. The machine must reach pypi.org and registry.npmjs.org (to install packages) and, when you load data, the World Bank APIs. Nothing else is called: no AI model is installed (you enter every model endpoint, the decision model included, in the admin app) and the admin app's map and its interactive API page are off, because they would load from outside services.

```sh
git clone <the repository> && cd <it> && git checkout dev
scripts/native.sh setup --full      # once: a few minutes to a quarter of an hour
scripts/native.sh up --full
```

- `setup` creates `backend/.venv` and installs the backend's packages, and builds the admin app and the frontend. Run it again any time: it
  skips what is done. The first build of each web app can stop once with a Next.js security reminder; the script runs it again.
- `up` writes `backend/.env` on the first run (admin password and API token), starts the API, the admin app and
  the frontend as background programs, and waits until the API answers.
- Without `--full` only the API runs, and Node is not needed.

Check: `scripts/native.sh status`. Logs: `scripts/native.sh logs api` (also `admin`, `frontend`), or the files in `.native/logs/`.
Stop: `scripts/native.sh down`. Start from nothing: stop it, then delete `backend/data/` (the built data).

## Windows (PowerShell)

**You need:** Git, **Python 3.13** (python.org, choose *Install for me only*, no administrator rights, tick *Add python.exe to PATH*)
and, for `-Full`, **Node.js 20.9 or later** (the Windows zip from nodejs.org needs no installer: unzip it and add its folder to PATH).
Check: `py -3.13 --version`, `node -v`. Behind a company proxy set `HTTPS_PROXY` first. Same network access as above.

```powershell
git clone <the repository> ; cd <it> ; git checkout dev
scripts\native.ps1 setup -Full      # once: a few minutes to a quarter of an hour
scripts\native.ps1 up -Full
```

It does what the section above does. If PowerShell refuses to run the script: `powershell -ExecutionPolicy Bypass -File scripts\native.ps1 up -Full`.
Logs are in `.native\logs\`: each program has `<name>.log` and `<name>.err.log` (the API writes to `api.err.log`).
Other commands: `scripts\native.ps1 status`, `logs api`, `intake on`, `down`. If a package download is blocked, the script says so: it needs a proxy (`HTTPS_PROXY`).
Note: the PowerShell scripts were written from the shell ones and have been run only on macOS-style tooling so far; if one fails on
Windows, send the message it printed.

## After it starts

| What | Where |
|---|---|
| Frontend | http://localhost:3000 |
| Admin app | http://localhost:3100 |
| API | http://127.0.0.1:8100 (its `/docs` page is off: it would load from an outside service; the admin app's API page lists every endpoint) |

1. Open the admin app and sign in with the username and password the script printed at the end in a box ("YOUR LOGIN FOR THE ADMIN PAGE").
   Copy them then; they are also in `backend/.env` (`PROCINTEL_ADMIN_USER`, `PROCINTEL_ADMIN_PASSWORD`), and `scripts/native.sh password` shows
   them again. Nobody can sign in before an admin exists; the scripts create this one.
2. **Settings, Models:** set the answer model, the judge and the **embedding model** (each has a *Test this model* button). A hosted model needs
   only its provider's key, saved once on the same page; a server of your own needs its address. Set the embedding model before step 3: once
   passages are embedded it is locked to what the stored vectors were made with.
3. **Data page:** switch data intake on, or run `scripts/native.sh intake on`. A new install starts with intake **off** and no data; switching it
   on builds the data from the live World Bank APIs. For a quick first try, in Settings set **Reports to load first** to 20 before
   switching on (default 120 reports). Follow the progress on the admin Jobs page.
4. When the build is done the frontend shows data. `intake off` pauses a build at its next step and `intake on` continues it.

## Commands

| Command | What it does |
|---|---|
| `setup [--full]` | Creates the Python environment and installs the backend's packages; with `--full` builds the admin app and the frontend (needs Node.js) |
| `up [--full]` | Writes `backend/.env` on the first run, starts the API and with `--full` the two web apps as background programs, waits until the API answers |
| `intake on\|off\|status` | Switches **data intake** (the build from the live World Bank APIs). `on` before any build has finished queues the first build |
| `password` | Shows the admin username and password again (the same box `up` prints at the end) |
| `status` | The programs (running or not) and API health |
| `logs [name]` | Shows the program's log in `.native/logs/` (`api`, `admin`, `frontend`) |
| `down` | Stops the programs; the data stays in `backend/data/` |

`--full` (`-Full` in PowerShell) goes on `setup` and `up`: set it up and start it the same way.

## What gets created

| File or folder | What it is |
|---|---|
| `backend/.env` | Copied from `backend/.env.stack.example` with a generated admin password and API token. Settings for the model APIs can go here too. Git-ignored: keep it private |
| `.native/` | Process ids (`run/`), logs (`logs/`) and the HTTP cache. No AI model is downloaded here. Git-ignored |
| `backend/data/` | The DuckDB data files. Delete the folder to start from nothing |

## Ports

| Program | Default | Change it with (an environment variable) |
|---|---|---|
| API | 8100 | `PRISM_API_PORT` |
| Admin app | 3100 | `PRISM_ADMIN_PORT` |
| Frontend | 3000 | `PRISM_FRONTEND_PORT` |
| Decision model | 8092 | `PRISM_LAYA_PORT` |

## The public admin site (Vercel and a Cloudflare tunnel)

`scripts/restart-admin-tunnel.sh` (macOS or Linux) opens a free Cloudflare quick tunnel to the backend on port 8000, points the Vercel project `procintel-admin` at the new address, redeploys it and checks it, in about two minutes. Run it when the site shows 502 or 530: the tunnel address changes every time the tunnel restarts, and the site only knows the address it was given. It needs `cloudflared`, Node, `rsync` and a Vercel login on that computer.

`scripts/install-admin-watchdog.sh` (macOS) installs a LaunchAgent that runs `scripts/admin-tunnel-watchdog.sh` at login and every 2 minutes. It asks the site's backend route; on a 502, a 530 or no answer it starts Colima and the `procintel-api` container if they are down and runs `restart-admin-tunnel.sh`, and only when the Mac has internet (after a wake it waits up to 90 seconds for it). After a repair that worked it waits 10 minutes; after one that failed it tries again on the next run (2 minutes later), and after 5 failures in a row it waits 10 minutes. A Mac that is asleep runs nothing, so the site is down until it wakes; the first run after waking repairs it. Log: `~/.procintel-demo/admin-watchdog.log`. Remove it with `scripts/install-admin-watchdog.sh --remove`.
