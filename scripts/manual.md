# Run PRISM by hand (no scripts)

For a computer where the install scripts are not allowed to run (a company PowerShell policy, for example). You type a few commands
yourself instead. Same result as `native.sh` / `native.ps1`: the backend API, the admin app and the frontend, all on your own computer.

**Jump to:** [What you need](#what-you-need) · [Windows](#windows) · [macOS and Linux](#macos-and-linux) ·
[The decision model (optional)](#the-decision-model-optional) · [First time in the admin app](#first-time-in-the-admin-app) · [Stop and start again](#stop-and-start-again) · [If something fails](#if-something-fails)

> This page was written from what the scripts do. The scripts themselves are what has been run and checked on Windows and macOS;
> these typed-by-hand steps, and `npm run dev` in particular, have not been run end to end. If a step fails, tell the team which one.

## What you need

- **Python 3.13** (a different version will not do). Check: `python --version`
- **Node.js 20.9 or newer.** Check: `node --version`
- The project folder: download the ZIP from GitHub and unzip it. Below it is called `prism` (for example `C:\prism` or `~/prism`).

You will use **three terminal windows**, one each for the backend, the admin app and the frontend. Leave each one open while PRISM runs.

Pick a **password** for the admin login and a **long random token** (about 40 characters). Use the same token in the backend and the frontend.
On macOS and Linux, `openssl rand -hex 24` makes one. On Windows, any long string of letters and digits is fine.

## Windows

Use **Command Prompt** (`cmd`). It works even when PowerShell scripts are blocked. (PowerShell works too: write `$env:NAME="value"` where
this page says `set NAME=value`.)

**Window 1: the backend**

```bat
cd C:\prism\backend
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.lock
```

The second command takes a few minutes the first time. Then:

```bat
set PYTHONPATH=src
set PROCINTEL_ADMIN_USER=admin
set PROCINTEL_ADMIN_PASSWORD=pick-a-password
set PROCINTEL_API_TOKEN=your-long-random-token
set PROCINTEL_JOBS=1
set PROCINTEL_COOKIE_SECURE=0
set PROCINTEL_INTAKE_DEFAULT=off
.venv\Scripts\python -m uvicorn procintel.api.app:app --host 127.0.0.1 --port 8100
```

The `set` lines only last for this window, so use the same window every time you start the backend.

**Window 2: the admin app**

```bat
cd C:\prism\admin
npm ci
set API_URL=http://127.0.0.1:8100
npm run dev
```

**Window 3: the frontend**

```bat
cd C:\prism\frontend
npm ci
set PROCINTEL_API_URL=http://127.0.0.1:8100
set PROCINTEL_MONITORING_TOKEN=your-long-random-token
npm run dev
```

## macOS and Linux

**Terminal 1: the backend**

```sh
cd ~/prism/backend
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.lock
```

The second command takes a few minutes the first time. Then:

```sh
export PYTHONPATH=src
export PROCINTEL_ADMIN_USER=admin
export PROCINTEL_ADMIN_PASSWORD=pick-a-password
export PROCINTEL_API_TOKEN=your-long-random-token
export PROCINTEL_JOBS=1
export PROCINTEL_COOKIE_SECURE=0
export PROCINTEL_INTAKE_DEFAULT=off
.venv/bin/python -m uvicorn procintel.api.app:app --host 127.0.0.1 --port 8100
```

**Terminal 2: the admin app**

```sh
cd ~/prism/admin
npm ci
API_URL=http://127.0.0.1:8100 npm run dev
```

**Terminal 3: the frontend**

```sh
cd ~/prism/frontend
npm ci
PROCINTEL_API_URL=http://127.0.0.1:8100 PROCINTEL_MONITORING_TOKEN=your-long-random-token npm run dev
```

## Where to open it

| What | Address |
|---|---|
| Admin page (sign in with `admin` and your password) | http://127.0.0.1:3100 |
| The app (frontend) | http://127.0.0.1:3000 |
| The API and its documentation | http://127.0.0.1:8100 and http://127.0.0.1:8100/docs |

`npm run dev` is the development server: the first time you open each page it takes a moment to prepare it. The install scripts build the apps
instead, which starts faster. To do that by hand, in `admin` and in `frontend`: set `NEXT_OUTPUT=standalone`, run `npm run build`, copy
`.next/static` to `.next/standalone/.next/static` and `public` (if there is one) to `.next/standalone/public`, then run `node server.js` inside
`.next/standalone` with the same settings as above plus `PORT` (3100 for the admin app, 3000 for the frontend) and `HOSTNAME=127.0.0.1`.

## The decision model (optional)

The scripts also start a small local model, "Laya", that makes the quick routing decisions. You can skip it and choose a hosted model for
the decision role in the admin app instead (Settings, Models). What the backend does without Laya and without a hosted decision model has not been checked.

To run Laya yourself:

1. Download `llama-server` from the llama.cpp releases (https://github.com/ggml-org/llama.cpp/releases): the file named like
   `llama-b…-bin-win-cpu-x64.zip` (Windows), `…-macos-arm64.zip` (Apple silicon Mac) or `…-ubuntu-x64.zip` (Linux). Unzip it.
2. Download `Laya-Q8_0.gguf` (about 0.45 GB) from https://huggingface.co/ggml-org/Laya-GGUF.
3. In a fourth window run:
   ```
   llama-server -m Laya-Q8_0.gguf --alias laya --host 127.0.0.1 --port 8092 -c 8192 -np 1
   ```
4. Before starting the backend, also set `PROCINTEL_DECIDE_API_BASE=http://127.0.0.1:8092` (`set` on Windows, `export` on macOS and Linux).

## First time in the admin app

Same as with the scripts:

1. Open the admin page and sign in with `admin` and your password.
2. Go to **Settings, then Models** and enter your three AI models (answer, search, check). Do the search model first: it cannot be changed once data is loaded.
3. Go to the **Data** page and switch **data intake** on. PRISM then loads the World Bank data. This takes a while; watch it on the **Jobs** page.
   (For a quick first try, set "Reports to load first" to 20 in Settings before you switch intake on.)
4. Open the app and start using it.

## Stop and start again

Stop: press `Ctrl+C` in each of the windows. Start again: repeat only the last commands of each window (the `set` or `export` lines and the
`uvicorn` / `npm run dev` line). You do not install again. Your data stays in the project folder (`backend/data`).

## If something fails

- **`py -3.13` or `python3.13` is not found:** install Python 3.13, or use the full path to its `python` program in the same place.
- **`pip install` cannot reach the internet:** your company may need a proxy. Set `HTTPS_PROXY` (`set HTTPS_PROXY=http://proxy:port` on Windows,
  `export HTTPS_PROXY=http://proxy:port` on macOS and Linux) in the same window and try again.
- **`pip install` fails on one package, saying it needs to be built (Microsoft C++ Build Tools):** that package has no ready-made version for
  your computer. Note its name and tell the team. This happens on Windows computers with an ARM processor; it does not on ordinary x64 ones.
- **The admin page says it cannot reach the API:** the backend window (window 1) must be running, and `API_URL` must be set in the admin window before `npm run dev`.
- **A port is already in use:** something else uses 8100, 3100 or 3000. Close it, or change the port and use the new one everywhere.

Back to the [scripts guide](README.md).
