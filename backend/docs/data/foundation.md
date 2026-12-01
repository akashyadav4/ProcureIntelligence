# The data foundation, as built

What the five foundation pieces ([phases.md](phases.md#foundation-now-before-sprint-0)) are in the code, how to use them,
what was verified and what is still open. Written 2026-11-11 on branch `data-foundation`.

```mermaid
flowchart LR
    subgraph SRC["Data sources (PROCINTEL_DATA_SOURCE)"]
        L["local<br/>main DuckDB file"]
        P["parquet<br/>folder of tables"]
        D["databricks<br/>Unity Catalog schema"]
    end
    C["Serving contract v0<br/>contracts/serving/v0"]
    S["Sync<br/>check, copy, verify, swap"]
    ST["Serving store<br/>+ versions, standard columns,<br/>coverage report"]
    API["Backend API<br/>/data/* for the admin portal"]
    L & P & D --> C --> S --> ST --> API
```

## The pieces

| Piece | Where | Use it |
|---|---|---|
| 1 · Data source seam | `src/procintel/datasource/` (`base.py`, `local.py`, `parquet.py`, `databricks.py`) | `procintel.datasource.get()` picks the source from `PROCINTEL_DATA_SOURCE` (default `local`); an unknown name fails loudly |
| 2 · Serving contract v0 | `contracts/serving/v0/` (six topic files and `_standard.yaml`), `procintel.datasource.contract` | `python -m procintel.datasource.contract --source local` exits 1 on any failure |
| 3 · Parquet and Databricks sources | `parquet.py` (also `export()`), `databricks.py`; reference dataset `tests/fixtures/reference/` | `PROCINTEL_PARQUET_DIR`; `PROCINTEL_DATABRICKS_HOST`, `_SCHEMA` (catalog.schema), `_WAREHOUSE`, `_TOKEN` (the name of the variable holding the token) |
| 4 · Sync | `procintel.datasource.sync`, job kind `sync` | `python -m procintel.datasource.sync --source parquet` (dry run), `--apply` to do it; or the Data page |
| 5 · Standard columns, versions, coverage | `src/procintel/datamodel/` (`standard.py`, `history.py`, `coverage.py`) | run by the refresh (steps "versions kept", "standard columns", "coverage report"); each also runs alone with `python -m` |
| Intake switch | `procintel.core.intake`; held in the job worker, refused at every way in | the switch on the Data layer and Connectors pages; `GET/POST /data/intake` |
| Admin portal | `web/src/app/data/`, `web/src/components/data/`; backend `GET /data/overview` and friends | the **Data layer** tab for admins: Flow, Sources and contract, Activity, Coverage, API |

### Standard columns, as built

Every one of the 24 contract tables carries `_source`, `_source_ref`, `_ingested_at`, `_as_of`, `_public_from`,
`_classification` and `_row_hash` (rules per table in `procintel.datamodel.standard.RULES`). `_ingested_at` keeps the
first time a given content was stored, across rebuilds (table `_row_seen`). Every value is computed in UTC, so a row
hash is the same on every machine. `_classification` is `public` everywhere until decision D4.

The version columns (`_valid_from`, `_valid_to`, `_is_current`) are on the history tables `notices_history` and
`documents_history`, not on the current tables; `procintel.datamodel.history.as_of(con, table, when)` is the
point-in-time view. History starts on the day it was first run: earlier versions were never stored.
`_contract_status`, `_completeness` and `_link_confidence` from the [data model](data-model.md) are not built yet
(they belong to silver and gold in Phase 0).

### The intake switch

One setting stops all data coming in (`procintel.core.intake`, file `data/intake.json`, absent means on). Switched
from the top of the Data layer area or Pipeline → Connectors, or with `POST /data/intake {"on": false, "reason": …}`
(admins only). While it is off:

| Way in | While off |
|---|---|
| Scheduled source reads, "Read now", the weekly refresh, syncs | not queued and not started; a running one stops at its next step boundary and waits |
| Live MCP subscriptions | closed within 2 s, not reopened; a change heard is not read |
| Webhooks | 503 with `Retry-After: 300`; nothing stored, the sender delivers again later |
| Uploads, approving an upload, project media | refused (409) |
| Command-line refresh and sync | refuse to start |

Answers from the stored data, the admin pages and background jobs that read no source (evaluation, retention, tagging,
model training) keep running. Switching back on resumes every source where it stopped (cursors are kept) and runs the
held jobs in their usual order.

### What the sync guarantees

A failure at any step leaves the serving store as it was; the previous file is kept as
`procintel.before-sync.duckdb`. Tables outside the contract (app state such as `shadow`, `_row_seen`, history) are
kept from the current store. Every run, refusals included, is logged in `ops.sync_log` (`data/ops.duckdb`).

## Verified

- Contract v0 on the main database after piece 5: 120 checks pass (24 tables × present, columns, key, rows, standard).
- The reference dataset passes the same 120 checks as `parquet`, and through a simulated Databricks API (type
  translation and paged results).
- A full-size sync (all 24 tables, 179,399 rows) from a Parquet export into a copy of the database: applied in
  1.6 s, every row count equal.
- Piece 5's correction of the duplicated notice (`OP00208475`, stored twice as identical rows) gives exactly the
  tables a full model rebuild gives, row for row; its package now counts 5 notices instead of 6.
- Answers before and after piece 5, compared on copies: the options, the dashboard, 40 searches, the prediction frame
  and every assess field were identical, except the quoted precedents in 43 of 384 assess requests, which vary from
  run to run on identical data as well (46 of 384 in the control). Applied to the live database afterwards (backup
  `data/procintel.before-piece5-2026-11-11.duckdb`); live equals the compared copy row for row.
- A real refresh on a copy (fresh World Bank listings) ran the three new steps and still passed all 120 checks, with
  no notice stored twice.

## Open

- **Databricks live trial blocked** by the demo workspace: its warehouse is stopped and a start is refused with
  `DENY_NEW_AND_EXISTING_RESOURCES`. The source is tested against a simulated API only.
- **Precedents vary between runs.** In 46 of 384 assess requests the quoted evidence passages differed between two
  runs on identical data (search itself is identical); found while building the before/after comparison. Not caused
  by this work; worth a look before the gold set (US-501) is measured.
- **Postgres serving store**: the sync swaps DuckDB files only and refuses a Postgres store with a message.
- **Change reads** (`supports_changes`) are not built on any source; every sync reads whole tables.
- **Removals between refreshes**: the pipeline's partial reads never mark a removal; the weekly refresh does.
