# Moving to Azure: migration and how it scales

Status: plan, 2026-11-23. **Nothing here has been deployed to Azure.** Evidence tiers: **verified** = read in the code or measured on this Mac that day;
**estimate** = my reasoning, not measured (a load test replaces every estimate). How configuration works in general: [deployment.md](deployment.md).

## Target architecture

```mermaid
flowchart LR
  U[Users and the admin portal] --> I[Container Apps ingress: TLS, fixed domain]
  I --> A[API replicas x N]
  A --> P[(Azure Database for PostgreSQL)]
  A --> Q[Qdrant: vectors]
  A --> F[(Azure Files share: /data)]
  A --> M[Azure OpenAI / AI Foundry: models]
  W[Worker replicas x M] --> P
  W --> Q
  W --> F
  W --> M
  W --> D[Databricks workspace]
  K[Key Vault] -. secret references .-> A
  K -. secret references .-> W
```

One image runs both roles: the API (default command) and the worker (`python -m procintel.jobs.worker`, with `PROCINTEL_JOBS=external` on the API). The fixed domain replaces today's temporary tunnel.

## What each piece becomes

"Works today" means the backend needs only settings for it; "to build" means a small piece of code is missing.

| Piece | Azure service (proposed) | Setting | State |
|---|---|---|---|
| API | Container Apps, HTTP ingress, **at least 2 replicas** | image from Azure Container Registry | works today |
| Worker | Container Apps, no ingress | `PROCINTEL_JOBS=external` | works today |
| Database | PostgreSQL Flexible Server | `PROCINTEL_DB_URL=postgresql://...?sslmode=require` | works today (the image installs the extension at build) |
| Vectors | Qdrant as a container app with a volume | `PROCINTEL_VECTOR_URL` | works inside the private network; an API key is supported (`PROCINTEL_VECTOR_API_KEY`, verified against a real Qdrant with a key) |
| Settings, prompts, trained models | an Azure Files share mounted at `/data` on **every** replica | `PROCINTEL_DATA_DIR=/data` | works today; see "What limits you" no. 3 |
| Uploads and web cache | the same share, or an object store | `PROCINTEL_BLOB_URL` | share works today; `azure://` Blob adapter is **to build** (small: one class beside `S3Store`) |
| Models | Azure OpenAI or AI Foundry deployments | `PROCINTEL_LLM_MODEL=azure/<deployment>` + base + key | works today (LiteLLM). The embedding model must give the vectors' dimension, or the vectors are rebuilt |
| Secrets | Key Vault, referenced by the container apps | environment variables | works today (nothing is read from Key Vault by the code; the platform sets the variables) |
| Sign-in | Microsoft Entra ID | `PROCINTEL_AUTH` | **to build** (local accounts work today) |
| Data source | Databricks stays where it is | `PROCINTEL_DATA_SOURCE=databricks` + 3 settings and a token | works today; large tables are streamed through the external-links mode (`PROCINTEL_DATABRICKS_RESULTS`; written to Databricks' documented behaviour, **not tested against a live workspace**) |
| Admin portal | stays on Vercel, or a container app | its `API_URL` points at the Azure address | decision |

## Migration, step by step

The data is **copied**, not moved, so the laptop stays the rollback.

1. **See what is missing.** `python -m procintel.core.doctor --profile azure --offline` with the profile file from `deploy/profiles/azure.env.example`.
2. **Provision:** resource group, Container Registry, Container Apps environment, PostgreSQL (database `procintel`, SSL required, reachable from the apps), storage account with a file share, Key Vault, a Qdrant container app with a volume, and the model deployments.
3. **Build and push the image** from `backend/`: `az acr build -t procintel-api:<tag> .`
4. **Load the data once**, as a one-off job with the share mounted (the same three steps `compose.yaml`'s `seed` service runs, **verified**):
   `PROCINTEL_DATA_DIR=<folder holding a copy of ~/prism-data> python -m procintel.core.db copy-to-postgres --if-empty`, then `python -m procintel.core.vector_index sync`, then copy the trained models folder to `/data/models`.
   The source folder is about **1.0 GB** (verified; the main database is 356 MB), so upload it to the share first (`azcopy`).
5. **Configure the apps** from the profile, with the `[secret]` values as Key Vault references; run the doctor in the app's console without `--offline` until nothing fails.
6. **Start** the API (2 replicas) and one worker.
7. **Smoke test:** `GET /v1/health`; sign in; `GET /v1/projects`; `POST /v1/ask`; `POST /v1/packages/{id}/plan-check` with a public plan; the admin portal's Data page.
8. **Cut over:** change the admin portal's `API_URL` to the Azure address and redeploy it. Teammates get the new base address; the bearer token is the same value if you set it again. Stop the tunnel.
9. **Roll back** by pointing `API_URL` back; the Mac data was not touched.

## How it scales

### What the load looks like (verified, 2026-11-23, one user at a time, no load test)

| Kind of call | Measured |
|---|---|
| Reads: project, package | 0.4 to 2.3 s |
| `/assess` without lessons; `/timeline-predictions` | 0.1 s; 1.3 s |
| Risks and lessons; one project with all its packages | 2 to 5 s; several seconds |
| Model-bound: `/ask` | about 10 s |
| Model-bound: planning chat; recommendations | about 11 s; about 27 s |
| Model-bound: plan check | 9 s (2 checks) to 40 s (6 checks, a 3.4 MB plan) |

One API process, idle: **775 MiB** resident, about 0.3 % CPU, 18 processes and threads; the Dockerfile starts **one** server process per container (verified). It holds the search index, the vectors and the benchmarks in memory (verified in `api/state.py`); how much of the 775 MiB is each is **not profiled**. Data: 29,506 passages, 8,601 packages, 17,951 contract awards, 569,469 rows in 42 tables.

### Why it scales out

Once the database, the vectors and the files are shared, API replicas are interchangeable: add replicas for more requests. Workers scale separately and each job is claimed once (verified in `compose.yaml`: `--scale worker=3`). Postgres removes the single-writer limit of DuckDB files (verified: one writer per file), which is what blocks more than one API or worker today.

### What limits you, in the order you will meet it

1. **The models.** Most of the time and the cost is model calls, and a provider's request and token quotas cap throughput long before the servers do. Plan quota per deployment, use a cheaper model for background jobs (`PROCINTEL_BATCH_MODEL`), and rate-limit per caller. (Estimate: an answer makes several model calls; not counted.)
2. **Threads per process.** Request handlers that wait on a model run in the framework's thread pool, whose default is 40 threads per process (estimate: the library default, not checked here). A 10 s call holds a thread, so one replica serves roughly 4 such calls a second before requests queue. More replicas, not more CPU, is the lever.
3. **Edits are saved in files in the shared data folder.** The Settings page, prompts, pipeline rules, connectors and the intake switch are JSON files in `/data`; rules, connectors, prompts and the intake switch are read on each use, and the two that are cached in a process (settings and model keys) are re-read when another replica saves them (`core/shared_state.py`, checked every `PROCINTEL_SHARED_STATE_SECONDS`, default 2). **Verified on a local two-replica stack:** a setting and a model key saved on one replica showed on the other within about 3 s. Not verified: an Azure Files share (SMB), whose file timestamps may lag; the check compares the file's size and time, so keep the share's cache short.
4. **Memory grows with the corpus.** Each replica loads its own search index and vectors; startup took about 10 s here (observed). Ten times the passages would cost roughly ten times the memory per replica (estimate). Qdrant already serves vector search by URL; the keyword index is in the process too (estimate: it is built from the passages the process loads).
5. **Monitoring and package views are cached for up to 60 s per process** (`PROCINTEL_VIEWS_CACHE_SECONDS`, 0 = off; dropped by a data refresh, a status-rules edit or a new day). Uncached, `views.projects()` took 1.17 s (measured); the load test below still shows package pages slow when every call asks for a different package, because each one is a miss. At ten times the packages expect this to grow.
6. **Postgres goes through DuckDB's Postgres extension** (verified): each request attaches Postgres from an in-process DuckDB. The cost per request and which queries are pushed down are **not measured**; measure before sizing the database, and add a connection pooler if connections become the limit (estimate).
7. **The Debugging tab** keeps one DuckDB file per run in the data folder (verified). Locking on an SMB share is unreliable (estimate): keep that tab on one replica, or treat it as admin-only and occasional.

### Measured on a laptop (2026-11-23, two API replicas, Postgres and Qdrant, 10 virtual users, 30 s, read scenario, one replica each)

No errors. One process answered about 6 requests/s. 95th percentile: dashboard 0.5 s, projects 1.7-2.2 s, one project 2.2-2.5 s, **one package 4.9-6.8 s** (above the 2 s read target; the similarity search and forecast per package). So one replica is not enough for a few hundred users; the lever is more replicas, and the package page is the first thing to optimise. This is a laptop (4 CPUs shared with the databases), not Azure: read the shape, not the numbers. Run `scripts/loadtest.py` against the real deployment ([deploy/loadtest](../deploy/loadtest/README.md)).

### A starting size (estimate, to be confirmed by the load test on Azure)

API: 2 replicas, 1 vCPU and 2 GiB each, scaling to 6 on concurrent requests. Worker: 1 replica, 1 vCPU and 2 GiB, scaling on the length of the job queue. Postgres: 2 vCores. Qdrant: 1 vCPU and 2 GiB, one node (30k vectors is small). Before committing: run a load test (a few hundred concurrent users on `/v1/projects`, `/v1/ask` and `/v1/packages/{id}/plan-check`) and read the targets off it: reads under 2 s at the 95th percentile, answers under 30 s, no growth of memory over an hour.

### Cost

Model calls dominate. The levers: the cheaper background model, answer caching for repeated questions (not built; the views cache above covers only monitoring and package pages), per-token rate limits, and scaling workers to zero between data refreshes.

## What is built, and what is still open

| Piece | State |
|---|---|
| Settings and model keys shared across replicas | built; verified on two local replicas |
| `azure://account/container[/prefix]` Blob adapter (managed identity or connection string) | built; verified against Azurite, **not** a real storage account |
| Qdrant API key | built; verified against a real Qdrant |
| Bicep (`deploy/azure/`) and a GitHub Actions workflow (`.github/workflows/azure-deploy.yml`) | written; `az bicep build` and lint pass; **never deployed or what-if'd** (no subscription) |
| Views cache (monitoring, package pages) | built; tested |
| Microsoft Entra ID sign-in (bearer tokens, role from a claim) | built; tested with locally generated keys; **not tried against a real tenant** |
| Databricks external-links mode | built; tested against a stub; **not tried against a live workspace** |
| `GET /v1/metrics` (JSON and Prometheus) and the load test | built; used on the local stack |
| Doctor checks for all of the above | built |
| Package page speed (p95 5-7 s under load) | open: first thing to optimise |
| Answer caching, per-caller rate limits, scale-to-zero workers | open |
| Qdrant on an SMB share is not Qdrant's recommended storage | open: decide with the company (managed Qdrant, or a disk-backed volume) |

## Decisions needed from the company

The subscription and region (data residency); private networking or public endpoints; which model service (Azure OpenAI, Anthropic on Foundry, or a model they host); who owns the Databricks workspace and its token; the domain name; sign-in (Entra ID or local accounts); backups (Postgres point-in-time restore and Files snapshots) and recovery targets.
