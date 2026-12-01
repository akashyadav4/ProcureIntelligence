# Layers, versioning and the catalog

What goes in bronze, silver and gold; how versions are kept and the point-in-time view works; and how it is laid
out in Unity Catalog across environments. Draft for review, 2026-11-11.

## Three layers

```mermaid
flowchart LR
    subgraph BRONZE["Bronze · as received"]
        B1["One table per source<br/>rows or files exactly as read<br/>append only"]
    end
    subgraph SILVER["Silver · typed, versioned, linked"]
        S1["Observations<br/>(notice_obs, award_obs, plan_version …)"]
        S2["Entities<br/>(project, package, contract, organisation …)"]
        S3["Links with scores"]
        S4["Evidence<br/>(document, passage, lesson)"]
    end
    subgraph GOLD["Gold · products"]
        G1["Package view"]
        G2["Timeline comparables"]
        G3["Lessons index"]
        G4["Project and supplier profiles"]
        G5["Coverage and quality"]
    end
    B1 -->|"contract check<br/>+ mapping"| S1
    S1 --> S2
    S1 --> S3
    S2 --> S3
    B1 -->|"parse · chunk · embed"| S4
    S2 & S3 & S4 --> GOLD
```

| Layer | Holds | Rules |
|---|---|---|
| **Bronze** | One table per source, named `<source>__<dataset>`; files (PDFs, CSVs) in a volume, with a table of their metadata | Append only. Each load is keyed by source record ID and content hash, so a re-run adds nothing. Only ingest metadata is added (`_source`, `_source_ref`, `_ingested_at`) |
| **Silver** | The [data model](data-model.md): observations, entities, links, evidence | Typed and cleaned. Every row has the standard columns. Entities and observations keep every version. Rows that fail their contract stay in bronze with the reason |
| **Gold** | Products built for a use: what the backend, the models and the agent tools read | Rebuilt from silver. Each gold table has a fixed definition (columns, key, meaning), which is the **serving contract**: whatever provides gold must provide exactly that |

### Gold tables in the first release (proposed)

| Gold table | One row is | Read by |
|---|---|---|
| `gold.package_view` | One package, with its project, country, method, rounds, contract, suppliers, dates and every link's confidence | Assess, Plan, package evidence (PR-US-005) |
| `gold.timeline_comparables` | One package with the features known at the notice date and its outcome (days to award, or still open) | Timeline estimates and the model (PR-US-008) |
| `gold.passage_index` | One passage with its document, project, section, page, language, tags and classification | Search and lessons (PR-US-018) |
| `gold.lesson` | One lesson with its passage and project | Lessons search |
| `gold.project_profile` | One project with its ratings over time (self and independent), latest ISR and plan dates | Project context; disagreement detection |
| `gold.organisation_profile` | One organisation with its names, IDs, contracts and countries | Supplier history (PR-US-006) |
| `gold.indicator` | One country, year and indicator | Country context |
| `gold.coverage` | One source, region, year and measure | Data steward screen; gaps stated in answers |

## Versions and the point-in-time view

Nothing is overwritten. When a source changes a record, the current silver row is closed and a new one opens:

```mermaid
sequenceDiagram
    participant S as Source
    participant B as Bronze
    participant V as Silver (versioned)
    participant E as Events
    S->>B: ISR rating changes (new report)
    B->>V: new row hash for the project's rating
    V->>V: close current row (_valid_to = now, _is_current = false)
    V->>V: insert new row (_valid_from = now, _is_current = true)
    V->>E: Rating.changed {from: Satisfactory, to: Moderately Unsatisfactory}
    E-->>E: rule: rating downgrade → alert, refresh package views
```

- **Point in time:** "what was known on date D" is every row with `_public_from <= D`, taking for each key the
  version current on D. This answers audits and makes model tests fair (no future data in training).
- **Withdrawn or corrected:** a removed record closes its current version and adds a removal marker; its passages
  leave search, and answers that cited it are flagged.
- **What counts as a change:** each entity declares the fields it watches (as `EntityType.watched` does today);
  only a change in those fields makes a new version.
- In Databricks, Delta time travel also keeps history of every table; the version columns are still needed
  because time travel expires and does not record when something became public.

## Unity Catalog layout (proposed)

One catalog per environment, the same schemas in each, so moving from dev to production changes one setting.

```text
prism_dev / prism_staging / prism_prod          catalog per environment
├── bronze        one table per source (<source>__<dataset>); volume raw_files for documents
├── silver        observations, entities, links, evidence (the data model)
├── gold          products the backend and tools read
├── ops           data contracts, contract-check results, coverage, load log
└── ml            features, model outputs; models themselves in the MLflow registry
```

| Environment | Holds | Who |
|---|---|---|
| dev | Samples of each source | Engineers |
| staging | Full public data; the evaluation harness runs here | Engineers, evaluation |
| prod | What pilot users see | Read by our backend's service principal |

Tags on every table, used for access at query time:

| Tag | Values |
|---|---|
| `classification` | public · official_use_only · confidential · strictly_confidential |
| `source` | the source ID from the registry |
| `owner` | the data steward |
| `contains_personal_data` | true · false (personal data is stripped at ingestion; this marks anything that slips through) |

Row filters and column masks are applied from these tags, so a user only sees what their role allows, every time
they search (Thinking Notes §10; Capabilities PR-US-036).

## Where the transformations run

The bronze → silver → gold steps are written as **SQL files**, one per table, plus Python only where SQL cannot do
the work (parsing PDFs, embeddings, entity matching). The same SQL runs:

- **in Databricks**, as jobs over Delta tables (the target);
- **locally**, on DuckDB, for development and tests without a workspace.

Today these steps are Python functions over DuckDB (`procintel.ingestion.tables`, `procintel.ingestion.refresh`
and others). Moving them to SQL files is gradual: each table moves when it is next changed, and the results are
compared before and after.
