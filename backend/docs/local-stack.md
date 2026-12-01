# Running the backend in containers on your own machine

`scripts/stack.sh` (macOS, Linux, WSL, Git Bash) and `scripts\stack.ps1` (Windows PowerShell), in the `scripts/` folder at the repository root (run them from there), do the same steps. Both call
`docker compose`, so anything they do can be done by hand.

## Install first

Everything runs in Docker, so you need Git, Docker with the Compose plugin, and access to three models. Nothing else
(no Python, no Node) is needed for this route.

| | macOS | Windows 10/11 | Linux |
|---|---|---|---|
| Git | `xcode-select --install` or `brew install git` | [git-scm.com](https://git-scm.com/download/win) | `sudo apt install git` (or your package manager) |
| Docker | [Docker Desktop](https://www.docker.com/products/docker-desktop/), or `brew install colima docker docker-compose` then `colima start --cpu 4 --memory 6 --disk 60` | Docker Desktop with the **WSL 2 backend** (it offers to turn on WSL 2 and needs virtualization enabled in the BIOS) | Docker Engine and the compose plugin: [docs.docker.com/engine/install](https://docs.docker.com/engine/install/), then `sudo usermod -aG docker $USER` and log in again |
| Run the script | `scripts/stack.sh up` | `scripts\stack.ps1 up` in PowerShell (or `scripts/stack.sh up` inside WSL) | `scripts/stack.sh up` |

Give Docker at least **6 GB of memory and 20 GB of disk** (the images, the Postgres and Qdrant data and the 0.45 GB decision
model). Check it works before starting: `docker run --rm hello-world` and `docker compose version`.

Models: you need an API (URL and key, or a hosted provider's key) for the **answer writer**, the **embedding model** and,
optionally, the **judge**. The decision model needs nothing from you; it runs in a container.

Not allowed or not wanting to use Docker? The no-Docker scripts for Windows, WSL, Linux and macOS are in [no-docker.md](no-docker.md); the manual Python route (virtual environment, local llama.cpp servers) is in the
[backend README](../README.md), sections 1 to 4.

## What starts

| Container | What it is |
|---|---|
| `api` | The FastAPI backend on http://127.0.0.1:8100 (docs at `/docs`) |
| `worker` | Background jobs: the data build, change detection, drift checks |
| `postgres`, `qdrant` | Tables and vectors |
| `laya` | The decision model (evidence gate, fact check, passage tags): llama.cpp on the CPU, `ggml-org/Laya-GGUF` Q8_0, downloaded once into the `laya-cache` volume |
| `seed` | Runs once: loads `./data` (a copy of an existing build) when it has one; otherwise the stack starts empty |

The answer, embedding and judge models are not containers. They are the URLs and keys in `.env`.

## The whole stack: frontend and admin app too

```bash
scripts/stack.sh up --full         # macOS / Linux / WSL      (Windows PowerShell: scripts\stack.ps1 up -Full)
```

Adds two containers to the above, both talking to the API container: the **admin app** (http://localhost:3100) and the
**frontend** (http://localhost:3000). `docker compose` at the repository root (`compose.yaml`) is what it runs, with the settings
of `backend/.env`; the first `up --full` also builds both images (a few minutes). Later commands (`intake on`, `status`,
`logs frontend`, `down`) work on whichever stack is running. If a port is taken on your machine, set `PRISM_FRONTEND_PORT` or
`PRISM_ADMIN_PORT` in `backend/.env`.

- **Sign in** to the admin app with the admin user and password in `backend/.env`.
- **Frontend backend address:** the frontend reads `PROCINTEL_API_URL` and `PROCINTEL_MONITORING_TOKEN` (see
  `frontend/.env.example`). Unset, it uses the hosted demo backend; the stack sets them to the API container and your API token.
  Without the full stack, `npm run dev` in `frontend/` with those two variables in `.env.local` talks to a backend on
  http://127.0.0.1:8100.
- **Models:** the **answer model**, the **judge** and the **embedding model** are set in the admin app (Settings page, Models, then
  save), and reach the worker without a restart. Each has a *Test this model* button. A hosted model (`openai/gpt-5.5`,
  `openai/text-embedding-3-small`) needs only its provider's key (saved once on the same page); a server of your own needs its
  address. The stack runs the decision model for you (`laya`); you bring the others. **Set the embedding model before switching
  intake on**: while no passage is embedded it can be changed freely, afterwards it is locked to what the stored vectors were made
  with (changing it means embedding them again: `.env`, then a refresh from the Jobs page). Without one the first build skips
  the embeddings and search is by keywords only.
- Pixie's voice and the James demo account need a Gemini key (`GEMINI_API_KEY` in `backend/.env`) and, for the voice, a speech
  service on port 8000 of the machine; they are optional and not part of the stack.

## Steps

1. `scripts/stack.sh up` (or `scripts\stack.ps1 up`). The first run writes `.env` and stops so you can fill in the models.
2. Fill in the models, either in `.env` (`PROCINTEL_EMBED_*`, `PROCINTEL_LLM_*`, `PROCINTEL_JUDGE_*`) or, with the admin app running, on its Settings page. The embedding model is the one that matters before the first build. Run it again if you changed `.env`.
3. The API starts with **data intake off** and an empty database; the Settings and Data pages work, answers that need data say
   `503 no data yet`.
4. Switch intake on: admin portal, Data page, or `scripts/stack.sh intake on`. The first build starts from the live World Bank APIs.
   A smaller first build: set `PROCINTEL_FIRST_BUILD_ICRS` in `.env` before switching on (default 120 reports).
5. When the build job is `done` the API loads the data by itself.

## Good to know

- Switching intake off holds every job that reads a source (the build stops at its next step and continues when it is back on).
- The embedding model must produce the dimension in `PROCINTEL_EMBED_DIM` (256 by default). Changing the embedding model after a
  build means embedding the passages again (switch intake on, then run the refresh job from the Jobs page).
- Without an embedding model the build skips embeddings (search is keyword-only); without the decision model it skips tags.
- Windows: use Docker Desktop with the WSL 2 backend and keep the repository inside the WSL file system if file access is slow.
  If PowerShell blocks the script: `powershell -ExecutionPolicy Bypass -File scripts\stack.ps1 up`.
- `docker compose down -v` also deletes the volumes (all built data).
