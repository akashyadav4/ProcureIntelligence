# Swappable components

Every part of PRISM's data path sits behind an interface, and a setting picks the implementation. A replacement is
accepted only when it passes the same contract tests (Capabilities PR-US-042; Technical non-functional
requirement "Portability"). Draft for review, 2026-11-11.

## Our backend stays

The backend in this repository (API, Assess, Ask, Plan, the prediction models, the worker, events, rules and the
web app) is kept. What changes is **where its data comes from**: Databricks becomes the governed home of the data,
and the backend reads gold tables into its own serving store on a short cycle. No request waits on Databricks.

```mermaid
flowchart LR
    subgraph SOURCES["Data source (setting: PROCINTEL_DATA_SOURCE)"]
        L["local<br/>today's DuckDB files"]
        D["databricks<br/>gold tables via SQL warehouse"]
        P["parquet<br/>a folder of exported gold tables"]
    end
    SYNC["Sync<br/>checks the serving contract,<br/>copies gold, swaps it in"]
    subgraph SERVE["Serving store (setting: PROCINTEL_DB_URL)"]
        DU["DuckDB files"]
        PG["Postgres"]
    end
    subgraph APP["Our backend (unchanged)"]
        API["API · Assess · Ask · Plan · models"]
        ST["App state: feedback, jobs,<br/>audit, accounts"]
    end
    L & D & P --> SYNC --> SERVE --> API
    API --- ST
```

App state never comes from a data source and is never touched by a sync.

## The components

| Component | Interface | Implementations | Setting | Today |
|---|---|---|---|---|
| **Data source** | Lists gold tables, reads a table (all rows or changes since a version), reports its as-of time | `local`, `databricks`, `parquet` | `PROCINTEL_DATA_SOURCE` | Built: `local`, `parquet`, `databricks` (`procintel.datasource`); the sync reads through it ([foundation.md](foundation.md)) |
| **Serving store** | A database connection that runs the backend's SQL | DuckDB files, Postgres | `PROCINTEL_DB_URL` | Built (`procintel.core.db`) |
| **Vector store** | Stores passage vectors, ranks them with filters | In memory, Qdrant | `PROCINTEL_VECTOR_URL` | Built (`procintel.core.vector_index`) |
| **File store** | Stores raw files and uploads | Local folder, S3-compatible | `PROCINTEL_BLOB_URL` | Built (`procintel.core.blob`) |
| **Language and embedding models** | Chat, embeddings, vision, judging | Any OpenAI-compatible endpoint, local or hosted | `PROCINTEL_LLM_*`, `PROCINTEL_EMBED_*`, model profiles | Built |
| **Source connectors** | Read a source since a cursor | See the [connector library](sources-and-contracts.md#connector-library) | Source descriptors | Built in code; registry proposed |
| **Rules and thresholds** | Versioned configuration | Files and the Settings page | Settings page | Partly built (rules page; versions not recorded yet) |

## Data source settings

| Setting | For | Example |
|---|---|---|
| `PROCINTEL_DATA_SOURCE` | Which implementation | `local` (default) · `databricks` · `parquet` |
| `PROCINTEL_DATABRICKS_HOST` | Workspace URL | `https://adb-….azuredatabricks.net` |
| `PROCINTEL_DATABRICKS_WAREHOUSE` | SQL warehouse ID | |
| `PROCINTEL_DATABRICKS_SCHEMA` | Catalog and schema holding the tables (changed from a catalog-only setting when built) | `prism_dev.gold` |
| `PROCINTEL_DATABRICKS_TOKEN` | Name of the environment variable holding the token (the value is never in settings) | `PROCINTEL_DATABRICKS` (default) |
| `PROCINTEL_PARQUET_DIR` | Folder of exported gold tables | `data/gold/` |
| `PROCINTEL_SYNC_EVERY` | How often the sync runs (not built: syncs run when started from the Data page or the command line) | `5m` |

## Contract tests every data source must pass

1. **Serving contract:** every gold table the backend reads exists, with the defined columns and types.
2. **Keys:** each gold table's key is unique.
3. **Standard columns** are present and filled (`_source`, `_as_of`, `_classification`, …).
4. **Incremental read:** reading changes since a version returns only rows changed after it.
5. **Classification:** rows above the reader's clearance are not returned (once access rules are on).
6. **Round trip:** the same small reference dataset, loaded through the source, gives the same answers on a fixed
   set of Assess and Ask requests.

The `parquet` source doubles as the test fixture: a small reference dataset in Parquet runs the same tests in CI
without a workspace.

## How a sync works

1. Ask the source for its gold tables and their as-of time.
2. Check them against the serving contract; if any check fails, stop and keep the current data (fail loudly, alert
   the data steward).
3. Copy changed rows into a new copy of the serving tables.
4. Swap the new copy in, the same way the backend already reloads after a job (`reload_state`).
5. Log the sync: source, as-of time, rows per table, checks passed.
