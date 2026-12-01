# Running the backend in containers on your own machine

`scripts/stack.sh` (macOS, Linux, WSL, Git Bash) and `scripts\stack.ps1` (Windows PowerShell) do the same steps. Both call
`docker compose`, so anything they do can be done by hand.

## What starts

| Container | What it is |
|---|---|
| `api` | The FastAPI backend on http://127.0.0.1:8100 (docs at `/docs`) |
| `worker` | Background jobs: the data build, change detection, drift checks |
| `postgres`, `qdrant` | Tables and vectors |
| `laya` | The decision model (evidence gate, fact check, passage tags): llama.cpp on the CPU, `ggml-org/Laya-GGUF` Q8_0, downloaded once into the `laya-cache` volume |
| `seed` | Runs once: loads `./data` (a copy of an existing build) when it has one; otherwise the stack starts empty |

The answer, embedding and judge models are not containers. They are the URLs and keys in `.env`.

## Steps

1. `scripts/stack.sh up` (or `scripts\stack.ps1 up`). The first run writes `.env` and stops so you can fill in the models.
2. Fill in `PROCINTEL_LLM_*`, `PROCINTEL_EMBED_*` and, if you want the evaluation report, `PROCINTEL_JUDGE_*`. Run it again.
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
