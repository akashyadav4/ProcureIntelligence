# Sources, ingestion and data contracts

How any number of sources, of any kind, get into PRISM; the data contract each one must meet; and how quality and
coverage are measured. Draft for review, 2026-11-11.

PRISM will read **many** sources: the System Architecture v3 diagram groups them into six families, and the data
source inventory already lists 68 (23 structured, 16 semi-structured, 29 unstructured). The foundation is built so
that **adding a source is configuration, not a change to the core**.

## Source families (System Architecture v3)

| Family | Examples | Kinds |
|---|---|---|
| Operations & Development | ISRs, ICRs, IEG evaluations, lessons, PADs, CPF, CPIA | Semi-structured, unstructured, structured |
| Fiduciary / Procurement | STEP activities, procurement plans, contracts, amendments, bid evaluations | Structured, semi-structured |
| Financial, Risk & Compliance | Disbursements, trust funds, audit findings, debarment list, complaints | Structured |
| Country & Expertise | Policies, regulations, market benchmarks, specialists, Communities of Practice | Unstructured, structured |
| Open & External Data | Documents & Reports API, ProACT, OCDS data, company ownership and sanctions | All kinds |
| Real-time & Geospatial (later) | Satellite and drone imagery, IoT sensors, disaster data | Real-time |

## Adding a source: three declarations, no core code

Every source is described by three things, kept as versioned configuration next to the code:

```mermaid
flowchart LR
    D["1 · Source descriptor<br/>what it is, how to reach it,<br/>who owns it, who may see it"]
    C["2 · Data contract<br/>required fields, keys,<br/>checks, refresh, known gaps"]
    M["3 · Mapping<br/>which observation or entity<br/>its rows become"]
    D --> R["Source registry"]
    C --> R
    M --> R
    R --> P["Ingestion pathway<br/>(one per kind)"]
    P --> B["Bronze table<br/>for this source"]
    B -->|"contract check"| S["Silver observations<br/>and entities"]
```

1. **Source descriptor.** Which family and kind it is; which connector reads it (from the connector library
   below) with its settings; how often; the bronze table it lands in; its owner (the data steward); its
   classification; its phase and status.
2. **Data contract.** What a valid load looks like (next section).
3. **Mapping.** For structured sources, a SQL file that turns bronze rows into silver observations or entities.
   For documents, the document type, which decides how it is parsed, chunked and which fields are extracted.

The registry reads all descriptors at start-up. Detection, the job queue, the event rules, the Connectors page and
the coverage report all work from the registry, so a new source shows up everywhere once it is registered.

Only a **new kind of connector** (a protocol PRISM has never read) needs code, and it is written once and reused by
every source that speaks that protocol.

### Example descriptor (proposed format)

```yaml
# sources/finances_one_contract_awards.yaml
id: finances_one.ds00005
name: Contract awards in IPF, FY2020 onward
family: fiduciary_procurement
kind: structured                     # structured | semi_structured | unstructured | realtime
connector:
  type: http_api                     # from the connector library
  url: https://financesone.worldbank.org/api/...   # placeholder
  cursor: as_of_date                 # read only what is new since the last run
schedule: daily
lands_in: bronze.finances_one__contract_awards
contract: contracts/contract_awards.yaml
mapping: mappings/award_obs.sql
owner: procurement data owner (to name)
classification: public
phase: 1
status: live                         # planned | sample | live | retired
```

### Connector library

| Connector | Reads | Today |
|---|---|---|
| `http_api` | REST APIs with a cursor (World Bank Projects, notices, Documents & Reports, indicators, Finances One) | Built, as code per source (`procintel.ingestion`, `procintel.pipeline.entities`) |
| `webhook` | Pushes from a source, checked by signature | Built (`procintel.pipeline.webhook`) |
| `upload` | Files added in the app | Built (`procintel.intake`) |
| `mcp` | MCP servers, including Databricks functions | Built (`procintel.pipeline.mcp_source`, `scripts/databricks_mcp_server.py`) |
| `file_drop` | Files landed in a folder or object store (CSV, Parquet, PDF) | Not built |
| `table` | A table in another database or catalog (Unity Catalog, SQL warehouse, Postgres) | Not built |
| `stream` | Event streams and real-time feeds | Not built (later) |

Today each source is declared in code (`EntityType` in `procintel.pipeline.entities`, eight of them). The registry
turns those declarations into configuration; the connectors behind them stay.

## Four ingestion pathways, one per kind

From the Technical Architecture, refined by the Thinking Notes. The pathway is picked by the descriptor's `kind`.

| Pathway | For | Steps |
|---|---|---|
| **Structured** | STEP, Finances One, Projects API, CPIA/WGI, debarment list | Read new rows since the cursor → bronze as received → contract check → mapping SQL into silver observations → versioned upsert of entities → links |
| **Semi-structured** | Procurement plans, ISRs, PPSDs, notices, bid reports | Fetch file → bronze (file plus metadata, keyed by document ID and content hash) → layout parsing and OCR where needed → field extraction, checked against a sample people reviewed → observation rows (plan version, ratings) → compare with the previous version |
| **Unstructured** | ICRs, IEG reviews, guidance, lessons, knowledge briefs | Fetch file → bronze → text per page with a quality score → section-aware passages with a context line → embeddings per model → lesson extraction → tags (country, sector, method, year, language) |
| **Real-time** (defined, not built) | Satellite, sensors, live feeds | Stream into bronze with event time → windowed summaries into silver |

All four write the [standard columns](data-model.md#columns-on-every-row) and raise the same change events
(`<Type>.added`, `.changed`, `.removed`) that the existing rules and job queue already act on.

## Data contracts

One contract per source group (Agile documentation §4). A contract fixes what a valid load looks like; a load that
breaks it **fails loudly** and nothing reaches silver; every answer that depends on a known gap says so
(Capabilities PR-US-007).

### What a contract contains (proposed format)

```yaml
# contracts/contract_awards.yaml
id: contract_awards
version: 1
applies_to: [finances_one.ds00005, finances_one.ds01004]
grain: one row per contract and supplier
keys: [wb_contract_number, supplier_id]
required: [project_id, wb_contract_number, signing_date, supplier, amount_usd, procurement_method]
checks:
  - row_count_matches_source                 # the API's own count
  - no_duplicate_keys_after_rerun
  - project_id matches '^P[0-9]{6}$'
  - amount_usd >= 0
  - signing_date <= as_of_date
  - share_joined_to_project >= 0.95
refresh: daily
freshness_limit: 1 day
known_gaps:
  - "FY2017-19: no award data in public datasets"
  - "Prior-review contracts only before FY2016 (DS01004)"
  - "Supplier country is the place of registration"
classification: public
owner: procurement data owner (to name)
```

### Contracts per source group

From the Agile documentation's table, plus the sources the other documents add. Refresh is the target; freshness
is checked against it.

| Source group | Refresh | Join keys | Known gap, and how it is handled |
|---|---|---|---|
| Contract awards (DS00005, DS01004) | Daily | Project ID, contract number | Prior-review contracts only before FY2016; FY2017–19 missing; supplier country is place of registration. Coverage shown per project |
| Projects portfolio | Weekly | Project ID | Agency names vary; resolved by entity matching |
| Disbursements | Monthly | Project ID, financing ID | Per loan, not per contract; used as a project-level signal |
| Procurement notices | Daily | Project ID, notice ID, bid reference | Notice-to-award link is fuzzy; every match is scored |
| Procurement plans | On each new version | Project ID, plan version, activity reference | Templates changed over time; extraction checked against reviewed samples |
| ISRs | Weekly | Project ID, report date | Self-reported; weighted below independent sources |
| PADs | Weekly | Project ID | Plans, not outcomes; used as the baseline |
| ICRs | Weekly | Project ID | Exist only after closing |
| IEG evaluations | Weekly check | Project ID; sector, country | Lag behind closing |
| Guidance and CPFs | Each new edition | Topic; country, period | Superseded editions flagged, never cited for new packages |
| CPIA and WGI | Yearly | Country, year | CPIA covers IDA-eligible countries only; the year before each tender is used; gaps never filled with zero |
| Debarment list | Every 3 hours at source; daily for us | Supplier name, country | No supplier ID; every match goes to a person |
| STEP extracts (pending access) | Daily | STEP activity ID, project ID | Not available yet; the model has places for it (milestone, bid, amendment) |

## Quality score and coverage

### Quality inputs on every row

The Technical Architecture asks for a Data, Information and Knowledge quality score; the Agile documentation puts
the data quality and coverage report in the first release. The foundation stores the inputs on every silver row,
so any scoring formula can be computed and changed later without reloading:

| Input | Column | Meaning |
|---|---|---|
| Completeness | `_completeness` | Share of the contract's required fields that are filled |
| Validity | `_contract_status` | Pass, warn or fail against the source's contract |
| Freshness | `_as_of` vs the source's refresh | How old the data is against its own target |
| Linkage | `_link_confidence` | The weakest link the row depends on |
| Provenance | `_source`, `_source_ref` | That the row can be traced to its origin |

### Coverage report

One report, refreshed after every load, answering "where can PRISM be trusted?" (the "STEP data audit" of the
Technical Architecture's Phase 1, run on public data until STEP access is granted):

- Rows per source, per year and per region; rows that failed their contract and why.
- Link rates: notices to rounds, awards to contracts, contracts to packages, suppliers resolved, documents to
  projects.
- The 2016 break: records before and after the 2016 Procurement Framework (1 July 2016) counted separately.
- Known gaps by name: FY2017–19 awards; pre-2016 records without STEP keys; documents not in English.
- Freshness: per project, the date of the latest ISR and procurement plan, with overdue ones flagged.

The same numbers feed the data steward's monitoring screen (Capabilities PR-US-034) and the gaps an answer must
state (PR-US-007).
