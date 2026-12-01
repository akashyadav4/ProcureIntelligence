# PRISM data foundation

The consolidated design for PRISM's data layer: what the data is, where it lives, how it gets there, and how
every part can be swapped. It is the minimal foundation that the full product builds on, written before any code.

Status: **draft for review, 2026-11-11.** Nothing in this folder is built yet unless a line says "built" or
"today". The current code is described where it matters, so the gaps are visible.

## Where this design comes from

PRISM has several design documents, written at different times. They mostly agree; where they do not, this
design follows the later one and says so.

| Document | Date | What this design takes from it |
|---|---|---|
| PRISM Technical Architecture (MDCAO Idea Challenge) | earliest | Five layers; four ingestion pathways by source type; a data quality score per record and document |
| PRISM Architecture v2 and System Architecture v3 (diagrams) | v3: 2 Nov 2026 | Data Readiness & Integration and Knowledge Core layers; versioning and change detection; access at query time; point-in-time view |
| PRISM Thinking Notes | Nov 2026 | Bronze, silver and gold layers; handling of structured, semi-structured and unstructured data; entity resolution; keeping the knowledge base current |
| PRISM deck (with visuals) | Nov 2026 | The data model (core entities, source observations, label additions); the daily load; known gaps in public data |
| PRISM Data Source Inventory | 28 Oct 2026 | The 68 sources, their sensitivity, access and phase |
| Agile documentation | 3 Nov 2026 | Data contracts per source group; data stories with "done when" criteria; Databricks dev, staging and production |
| PRISM Capabilities and User Stories | 9 Nov 2026 | Configurable platform (PR-US-042, 043); freshness within 24 hours; known gaps stated in answers (PR-US-007) |
| `docs/Procurement Intelligence Pipeline.html` (this repo) | 5 Nov 2026 | The hybrid design: Databricks as the governed source, our services read gold on a short cycle |

Where they disagree, this design follows the later documents: real-time feeds are defined but not built for the pilot;
a graph database waits (links are tables); the platform is Databricks with Unity Catalog, to be confirmed with ITS.

## Principles

1. **Every part sits behind an interface, and a setting picks the implementation.** Data source, serving store,
   vector store, file store, models and rules can each be replaced without changing the code that uses them.
2. **Every implementation passes the same contract tests.** A swap is accepted only when the new implementation
   passes them (Capabilities PR-US-042).
3. **Nothing is overwritten.** Each change becomes a new dated version; the old one stays for the point-in-time view.
4. **Observations are kept apart from facts.** What a source said (a notice, an award row, a plan version) is
   stored as received; what we conclude from it (the package, the contract) is built from those observations and
   links back to them.
5. **Every row says where it came from, when it became public, what it reflects and who may see it.**
6. **Every load is checked against its data contract,** and a broken contract fails loudly instead of loading
   bad data quietly.
7. **Gaps are data too.** Missing links, missing years and low-confidence matches are recorded and reported,
   never hidden.

## The whole picture

```mermaid
flowchart LR
    subgraph SRC["Sources"]
        S1["Structured<br/>STEP · contract awards · projects · CPIA/WGI"]
        S2["Semi-structured<br/>procurement plans · ISRs · notices"]
        S3["Unstructured<br/>ICRs · IEG · guidance · lessons"]
        S4["Real-time (later)<br/>satellite · sensors"]
    end
    subgraph LAKE["Lakehouse (Databricks + Unity Catalog)"]
        B["Bronze<br/>as received"]
        SV["Silver<br/>typed · versioned · linked"]
        G["Gold<br/>products the app reads"]
        B --> SV --> G
    end
    subgraph OURS["Our services"]
        SYNC["Sync<br/>(data source setting)"]
        SERVE["Serving store<br/>DuckDB or Postgres · vectors"]
        API["Backend API"]
        APP["App state<br/>feedback · jobs · audit"]
    end
    S1 & S2 & S3 -->|"ingestion pathways<br/>+ data contracts"| B
    S4 -.-> B
    G -->|"every few minutes,<br/>never per request"| SYNC --> SERVE --> API
    API --- APP
```

## The documents in this folder

| Document | Answers |
|---|---|
| [data-model.md](data-model.md) | What the entities are, their grains, keys and links; the standard columns on every row; how today's tables map to the model |
| [layers-and-catalog.md](layers-and-catalog.md) | What goes in bronze, silver and gold; versioning and the point-in-time view; the Unity Catalog layout across environments |
| [sources-and-contracts.md](sources-and-contracts.md) | The four ingestion pathways; which sources come first; the data contract for each source group; quality scoring and the coverage report |
| [swappable-components.md](swappable-components.md) | Each replaceable part, the settings that pick it, and the contract tests a replacement must pass |
| [target-architecture.yaml](target-architecture.yaml) | PRISM at the end state (System Architecture v3 plus the data-layer design): every part from the sources to where people use it, with the feedback loop and governance, each marked have, partial or missing with what exists today and what is missing. Drawn by the portal's Data layer > Target tab, where an admin can also edit it (add cards, draw arrows, save; PUT /data/target checks every save and keeps the previous file in data/target-architecture.backup.yaml) |
| [foundation.md](foundation.md) | What the foundation built: the data sources, serving contract, sync, standard columns, versions, coverage report and the admin Data page; what was verified and what is open |
| [phases.md](phases.md) | How the data layer grows from the foundation through Phases 0–3: what each phase loads, proves and depends on, mapped to the releases and gates |

## Open decisions

| # | Decision | Recommendation | Blocks |
|---|---|---|---|
| D1 | Access to the real PRISM Databricks workspace (the current Free Edition workspace holds demo data only) | Request a dev workspace with the procurement catalog; build against a local stand-in until then | Running the `databricks` source against real data |
| D2 | STEP analytics access | Pilot extract first (Agile and Capabilities docs agree) | Bids, milestones, amendments, the STEP activity ID |
| D3 | Who builds silver and gold in Databricks: PRISM, or a shared platform team (Strata) | PRISM owns the procurement silver and gold; shared sources are read from whoever owns them | Where the transformation code lives |
| D4 | Classification labels | Use the Bank's own classes (Public, Official Use Only, Confidential, Strictly Confidential), taken from catalog metadata, never from the cover stamp | Access filtering |
| D5 | Package key before STEP access | `project_id/bid_ref` as today, replaced by the STEP activity ID through an ID map, never by rewriting keys | Stable package IDs |
| D6 | Serving store at scale | Postgres for app state and served gold; DuckDB stays the local and test default | Production deployment |
