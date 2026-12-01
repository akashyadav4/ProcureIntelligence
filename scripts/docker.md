# Running PRISM with Docker

For machines where Docker is installed and allowed. The default way to run PRISM, with no containers, is in [README.md](README.md).
Here the same project runs in containers: the backend API, a separate worker, Postgres, Qdrant, the decision model, and with `--full` the
admin app and the frontend. Scripts: `stack.sh` (macOS, Linux, WSL) and `stack.ps1` (Windows PowerShell), run from the repository root.
More detail: [backend/docs/local-stack.md](../backend/docs/local-stack.md).

**Jump to:** [macOS, Linux or WSL](#macos-linux-or-wsl) · [Windows](#windows-powershell) · [Commands](#commands) · [What gets created](#what-gets-created) · [Ports](#ports)

You can also let the one-line installer do it: set `PRISM_MODE=docker` before the `curl ... | bash` / `irm ... | iex` command (see [README.md](README.md#one-line-install)).

## macOS, Linux or WSL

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
- At the end it prints the addresses and where the password is: `grep PROCINTEL_ADMIN_PASSWORD backend/.env`.
- If the script is not executable: `bash scripts/stack.sh up --full`.
- Leave out `--full` to start only the backend; then there is no admin app or frontend.

At the end it prints a box with your admin username and password: copy them (also in `backend/.env`; `scripts/stack.sh password` shows them again).
Then continue with [after it starts](README.md#after-it-starts): sign in, set the models, switch data intake on.

## Windows (PowerShell)

**You need:** Git, and Docker Desktop with the **WSL 2 backend** (it offers to turn WSL 2 on; virtualization must be enabled in the
BIOS). Keep the repository inside the WSL file system if file access is slow. Check: `docker run --rm hello-world`.

```powershell
git clone <the repository> ; cd <it> ; git checkout dev
scripts\stack.ps1 up -Full
```

It does the same as above. If PowerShell refuses to run the script: `powershell -ExecutionPolicy Bypass -File scripts\stack.ps1 up -Full`.
The password: `Select-String PROCINTEL_ADMIN_PASSWORD backend\.env`. Alternatively run the `.sh` script from a WSL terminal.

## Commands

| Command | What it does |
|---|---|
| `up [--full]` | Writes `backend/.env` on the first run, builds the images, starts the containers, waits until the API answers. `--full` adds the admin app and the frontend |
| `intake on\|off\|status` | Switches **data intake** (the build from the live World Bank APIs). `on` before any build has finished queues the first build |
| `password` | Shows the admin username and password again (the same box `up` prints at the end) |
| `status` | Containers and API health |
| `logs [name]` | Follows the container logs (`api`, `worker`, `laya`, `admin`, `frontend`, ...) |
| `down` | Stops the containers; the data stays in the Docker volumes |

In PowerShell: `scripts\stack.ps1 up -Full`, `status`, `logs api`, `intake on`, `down`. `--full` / `-Full` goes on `up` only; the later
commands act on whichever stack is running.

Start from nothing (deletes all built data): `docker compose --env-file backend/.env down -v` from the repository root. A port is
taken: set `PRISM_FRONTEND_PORT` or `PRISM_ADMIN_PORT` in `backend/.env` and run `up --full` again.

## What gets created

| What | Where |
|---|---|
| `backend/.env` | Copied from `backend/.env.stack.example` with a generated admin password and API token. Git-ignored: keep it private |
| Docker volumes | The Postgres, Qdrant and decision-model data; `docker compose down -v` deletes them |

## Ports

API 8100 (always), admin app 3100 (`PRISM_ADMIN_PORT`), frontend 3000 (`PRISM_FRONTEND_PORT`).
