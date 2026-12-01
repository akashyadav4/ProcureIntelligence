# Deployment: how the backend is configured and hosted

Status: 2026-11-23. Evidence tiers: **verified** = read in the code or measured on this Mac that day; **estimate** = my reasoning, not measured.
The Azure plan and the scaling limits are in [azure.md](azure.md).

## The rule

**One image, and every difference between hosts is an environment variable.** The code never says "if Azure". Each thing you may want to swap sits behind an
interface that one setting selects. Secrets are references (a Key Vault secret, the *name* of a variable), never values in a file. The only files that know
about a platform are the deploy descriptors: `compose.yaml` today, a Bicep file for Azure (`deploy/azure/`, see azure.md).

Two independent choices:

1. **Hosting profile**: `local`, `compose` or `azure`: which settings a deployment must have.
2. **Data source**: `local` (the database the backend holds), `parquet`, or `databricks`: where the data comes from. Any hosting profile works with any data source.

## What can be swapped (verified in the code)

| Piece | Setting | Choices | Where |
|---|---|---|---|
| Data source | `PROCINTEL_DATA_SOURCE` | `local`, `parquet`, `databricks` | `procintel/datasource/` (a registry and one interface; a new source is one module and one line) |
| Database | `PROCINTEL_DB_URL` | empty: DuckDB files; `postgresql://...`: Postgres | `core/db.py`. With Postgres the six internal databases (main, feedback, jobs, pipeline, accounts, ops) become **schemas** in it, so several processes can write at once |
| Vector store | `PROCINTEL_VECTOR_URL` | empty: in memory per process; a Qdrant URL | `core/vector_index.py`. A key goes in `PROCINTEL_VECTOR_API_KEY` |
| Files (uploads, web cache) | `PROCINTEL_BLOB_URL` | empty: the data folder; `s3://bucket/prefix` (S3 or MinIO); `azure://account/container[/prefix]` (managed identity, or `AZURE_STORAGE_CONNECTION_STRING` for a test) | `core/blob.py` |
| Models | `PROCINTEL_LLM_*`, `_EMBED_*`, `_DECIDE_*`, `_JUDGE_*`, `_BATCH_*` | any OpenAI-compatible server, or a hosted model by a LiteLLM model string (`azure/<deployment>`, `anthropic/...`) | `core/llm.py`, `core/embed.py` |
| Background jobs | `PROCINTEL_JOBS` | `1`: in the API process; `external`: separate workers | `jobs/worker.py` |
| Sign-in | `PROCINTEL_AUTH` | `local` (accounts), `off`; plus Microsoft Entra ID bearer tokens when `PROCINTEL_OIDC_ISSUER` and `PROCINTEL_OIDC_AUDIENCE` are set (role from the `PROCINTEL_OIDC_ROLE_CLAIM` claim, default `roles`) | `auth/` |

## Settings profiles

`deploy/profiles/` has a settings file for each: [local](../deploy/profiles/local.env.example), [compose](../deploy/profiles/compose.env.example),
[azure](../deploy/profiles/azure.env.example), and [databricks](../deploy/profiles/databricks.env.example), which you **add** to one of the others. Copy,
fill in the `<...>` values, load it as the container's environment. No profile holds a secret.

## The doctor: is this deployment configured?

    python -m procintel.core.doctor --profile azure [--offline] [--json]

It reads the settings, says what is missing for the profile, and, unless `--offline`, tests each connection: Postgres, Qdrant, the object store, each model
address, the Databricks workspace. It changes nothing and prints no secret (a database URL is shown with the password as `***`). The exit code is 1 when anything fails, so a pipeline can
stop a bad deploy. `--json` is for scripts. With nothing set, `--profile azure` says (excerpt):

    [FAIL] database engine: DuckDB files allow one writer, so more than one API or worker process cannot write
            -> set PROCINTEL_DB_URL=postgresql://... (the same SQL runs; accounts, jobs and feedback become schemas in it)
    [FAIL] vector store: in memory: every API process loads its own copy of the vectors
    [FAIL] background jobs: PROCINTEL_JOBS='1': jobs run inside the API process
    [WARN] public docs: PROCINTEL_DOCS=on (default) -> set PROCINTEL_DOCS=off on a server reachable from the internet

What it checks per profile: **local** needs nothing (models optional). **compose** and **azure** need Postgres, a vector store, external jobs and sign-in on; **azure** also
refuses a model at a local address (it cannot be reached from Azure) and warns when the public `/docs` is on, the cookie is not Secure, or files sit in a folder every
replica must share. Unit tests: `tests/test_doctor.py`.

## Swapping to Databricks

Add `deploy/profiles/databricks.env.example` to the profile you use:

    PROCINTEL_DATA_SOURCE=databricks
    PROCINTEL_DATABRICKS_HOST=https://<workspace>.cloud.databricks.com
    PROCINTEL_DATABRICKS_SCHEMA=<catalog>.<schema>
    PROCINTEL_DATABRICKS_TOKEN=PROCINTEL_DATABRICKS      # the NAME of the variable that holds the token (the default)
    PROCINTEL_DATABRICKS=<token>                          # the token: from a secret store, never a file

- The backend reads the tables of one Unity Catalog schema through a SQL warehouse (the SQL Statement Execution API) and loads each into an in-memory DuckDB table with the
  column types translated, so the rest of the backend sees the same types as from any source. An unknown source name fails loudly instead of falling back to local.
- **The source must meet the serving contract** (`contracts/serving/`): the tables and columns the backend reads. The Data page's "check" runs the contract tests on a source; the doctor
  runs the same check.
- **Verified limit:** results come back inline as JSON, which suits tables up to a few hundred MB; bigger tables use the API's external-links mode (`PROCINTEL_DATABRICKS_RESULTS`), which is built to Databricks' documented behaviour but **not tested against a live workspace**.
- **Verified:** the change-detection source `McpRecord` read through Databricks is failing on this server today (see the failed reads on the Pipeline page): the swap is one
  setting, but the source on the other side has to work.
- A sync copies the source into the serving database (`POST /v1/data/sync`: dry run unless `apply`), so the backend serves from its own database and Databricks is read when you sync or check.

## Secrets

Settings are not secrets and secrets are not settings. API keys for models are set as environment variables or saved write-only on the Settings page (they are never returned by the API).
The Databricks token is a variable the setting only names. On Azure, a secret is a **Key Vault secret referenced by the container app**, which sets the environment variable; the profile files
mark each such value `[secret]`. The shared bearer token (`PROCINTEL_API_TOKEN`, at least 24 characters) is one of them.

## Running it somewhere new, in short

1. Pick a profile, copy its file, fill it in. 2. `python -m procintel.core.doctor --profile <p>`: fix what fails. 3. Start the API and a worker with the same environment. 4. `GET /v1/health`
(open) says the server is up; the admin portal's Data page shows the layers. For Azure, the whole path is in [azure.md](azure.md).
