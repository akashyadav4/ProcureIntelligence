# Data model

What PRISM's data is: the entities, what one row means (the grain), the keys, how entities link, and the columns
every row carries. Draft for review, 2026-11-11. It replaces [`docs/data-model.md`](../data-model.md) as the
design; that file still describes the tables built today.

The model follows the PRISM deck's data model slide: **core entities**, **source observations kept apart from the
facts**, and **additions PRISM needs for its labels**. Links between entities are tables with a score, which is
the knowledge graph in table form; a graph database can come later without changing the model.

## Four kinds of table

| Kind | What it holds | Example |
|---|---|---|
| **Observation** | What one source said, at one time, exactly as received (typed, but not interpreted). Never edited: a new statement is a new version | One procurement notice version; one row of the contract awards dataset as of a date; one procurement plan version |
| **Entity** | What we conclude from the observations: the thing itself, with one stable ID | A package; a contract; a supplier organisation |
| **Link** | A connection between two entities or between an observation and an entity, with how it was made and how sure we are | Award row → contract (exact, 1.0); notice → package (title match, 0.82) |
| **Evidence** | Documents and what is cut out of them for search | An ICR; one passage of it; one lesson |

App state (feedback, ratings, interventions, signed briefs, the audit log, jobs) is **not** part of this model. It
belongs to the application, lives in the application's own database, and is never replaced by a data sync.

## Entity-relationship diagram

```mermaid
erDiagram
    COUNTRY ||--o{ PROJECT : "hosts"
    PROJECT ||--o{ FINANCING : "funded by"
    PROJECT ||--o{ PACKAGE : "procures"
    PACKAGE ||--o{ PROCUREMENT_ROUND : "tendered in"
    PROCUREMENT_ROUND ||--o{ LOT : "split into"
    LOT ||--o{ CONTRACT : "awarded as"
    CONTRACT ||--o{ CONTRACT_PARTY : "signed by"
    ORGANISATION ||--o{ CONTRACT_PARTY : "party to"
    CONTRACT ||--o{ AMENDMENT : "changed by"
    PACKAGE ||--o{ MILESTONE : "planned and actual dates"
    PROCUREMENT_ROUND ||--o{ BID : "receives"
    ORGANISATION ||--o{ BID : "submits"

    PROJECT ||--o{ PLAN_VERSION : "plan published as"
    PLAN_VERSION ||--o{ PLAN_ACTIVITY_OBS : "lists"
    PLAN_ACTIVITY_OBS }o--|| PACKAGE : "observes"
    NOTICE_OBS }o--|| PROCUREMENT_ROUND : "observes"
    AWARD_OBS }o--|| CONTRACT : "observes"
    RATING_OBS }o--|| PROJECT : "rates"
    INDICATOR_OBS }o--|| COUNTRY : "describes"

    DOCUMENT }o--o{ PROJECT : "covers (document_project)"
    DOCUMENT ||--o{ PASSAGE : "split into"
    PASSAGE ||--o{ LESSON : "states"
    PASSAGE }o--o{ PACKAGE : "relevant to (scored link)"
```

Colours of the deck slide, in words: PROJECT, PACKAGE, PROCUREMENT_ROUND, LOT, CONTRACT and ORGANISATION are the
**core entities**; the `_OBS` tables and PLAN_VERSION are **source observations**; FINANCING, MILESTONE, BID,
AMENDMENT and CONTRACT_PARTY (the JV structure) are the **additions PRISM needs for its labels** (delay, re-bid,
amendment).

## Entities and grains

### Core entities

| Entity | One row is | Key | Comes from |
|---|---|---|---|
| `country` | One country or economy | `country_code` (ISO 3166 alpha-2) | Projects API, indicators API |
| `project` | One World Bank project | `project_id` (P123456) | Projects API |
| `financing` | One loan, credit or grant of a project | `financing_id` (e.g. IDA-12345) | Finances One; Projects API |
| `package` | One procurement activity in a plan | `package_id` (see [keys](#keys)) | STEP activity; today derived from notices |
| `procurement_round` | One attempt to buy a package: the first tender, or a re-tender after failure or cancellation | `round_id` = `package_id` + round number | Notices ("-2", "-3rd Tender" suffixes); STEP |
| `lot` | One lot of a round (a round without lots has one lot) | `lot_id` = `round_id` + lot number | Notices; award rows ("LOT2") |
| `contract` | One signed contract | `contract_id` = World Bank contract number | Contract awards datasets (DS00005, DS01004); STEP |
| `organisation` | One supplier firm, joint venture or individual, after merging its names and IDs | `organisation_id` (internal) | Entity resolution over STEP supplier IDs and names |
| `contract_party` | One organisation's role on one contract | (`contract_id`, `organisation_id`) | Award rows (one row per JV member today) |

### Additions for labels

| Entity | One row is | Key | Comes from |
|---|---|---|---|
| `milestone` | One stage of a package, planned and actual (advertised, bids opened, evaluated, signed) | (`package_id`, `stage`) | STEP stage dates (pending access); notices give partial dates today |
| `bid` | One bid in one round | (`round_id`, `organisation_id`) | STEP bid data (internal, Phase 2) |
| `amendment` | One change to a contract | (`contract_id`, `amendment_no`) | STEP Contract Management (contracts signed since Oct 2022); restructuring papers |

### Source observations

| Observation | One row is | Key | Comes from |
|---|---|---|---|
| `notice_obs` | One version of one procurement notice | (`notice_id`, `notice_version`) | Procurement notices API |
| `award_obs` | One row of a contract awards dataset as published on one date | (`dataset`, `source_row_key`, `as_of`) | Finances One DS00005 (FY2020 on), DS01004 (FY2001–2016) |
| `plan_version` | One published version of a project's procurement plan | (`project_id`, `plan_version_no`) | STEP-generated plans; Documents & Reports |
| `plan_activity_obs` | One activity row in one plan version | (`plan_version`, `activity_ref`) | Parsed from the plan |
| `rating_obs` | One rating given to a project by one report | (`project_id`, `doc_id`, `rating_name`) | ISRs, ICRs, IEG reviews (self vs independent) |
| `indicator_obs` | One indicator value for one country and year | (`country_code`, `year`, `indicator`) | CPIA, WGI, exchange rates, inflation |

### Evidence

| Entity | One row is | Key | Comes from |
|---|---|---|---|
| `document` | One version of one document | (`doc_id`, `doc_version`) | Documents & Reports API; uploads |
| `document_project` | A document covering a project (a report can cover several) | (`doc_id`, `project_id`) | Document metadata |
| `passage` | One section-aware piece of a document, with its context line | `passage_id` | Chunking |
| `passage_embedding` | One passage under one embedding model | (`passage_id`, `embedding_model`) | Embedding job; a new model makes a new set, never an in-place change |
| `lesson` | One lesson stated in a passage | `lesson_id` | Lesson extraction |

### Links

| Link | Connects | Built by |
|---|---|---|
| `notice_round_link` | `notice_obs` → `procurement_round` | Exact bid reference first, then title, then description similarity |
| `award_contract_link` | `award_obs` → `contract` | Contract number (exact) |
| `contract_lot_link` | `contract` → `lot` / `package` | Bid reference, then title; open tenders kept as not yet awarded |
| `organisation_alias` | A source's supplier ID or name → `organisation` | STEP supplier ID first, then name matching, blocked by country |
| `passage_package_link` | `passage` → `package` | Same project, or same sector and period |

Every link row carries `method` (exact, rule, similarity, model, person), `score` (0 to 1), `reviewed_by` and
`reviewed_at`. Matches below a threshold go to a review list, and a match against the debarment list is never used
without a person's review.

## Keys

1. **Use the source's own ID when it has one:** `project_id`, `contract_id` (contract number), `doc_id`,
   `notice_id`.
2. **Build a deterministic key when it does not:** `package_id` = `project_id/bid_ref` (as today), rounds and lots
   number from it.
3. **Map, don't rewrite.** When a better ID arrives (the STEP activity ID for packages), an `id_map` table
   records `(entity, source, source_id, internal_id)` and the internal key stays. Nothing that cited the old key
   breaks.
4. **Internal surrogate only where entities merge:** `organisation_id`, because one firm appears under several
   supplier IDs and names.

## Columns on every row

| Column | Meaning | On |
|---|---|---|
| `_source` | The source system and dataset, e.g. `finances_one.ds00005` | all |
| `_source_ref` | The record's ID or file in that source | all |
| `_ingested_at` | When we loaded it | all |
| `_public_from` | When it became public or known (notice date, disclosure date); drives the point-in-time view | all |
| `_as_of` | The date the data reflects (the dataset's as-of date, the report date) | all |
| `_classification` | Public, Official Use Only, Confidential, Strictly Confidential; taken from catalog metadata | all |
| `_valid_from`, `_valid_to`, `_is_current` | Version history: when this version replaced the previous one, and when it was replaced | silver |
| `_row_hash` | Fingerprint of the business columns; a changed hash makes a new version | silver |
| `_contract_status` | Pass, warn or fail against the source's data contract | silver |
| `_completeness` | Share of the contract's required fields that are filled | silver, gold |
| `_link_confidence` | The weakest link this row depends on, if any | gold |

## Today's tables against this model

Measured on the local database, 2026-11-11 (155 projects in 80 countries).

| Model | Today | Status |
|---|---|---|
| `country` | `country` (80) | Have |
| `project` | `projects` (raw), `project` (155) | Have |
| `financing` | none | Missing |
| `package` | `package` (8,366) | Have. Derived from notices; 5,623 packages have no tender date because only an award was published |
| `procurement_round` | `package.rebid_evidence` marks 40 re-tenders | Partial: rounds are not rows |
| `lot` | none (lots appear inside bid references, e.g. "/LOT2") | Missing |
| `contract` | `contract_award` (17,706 rows, 17,263 contract numbers) | Partial: one row per contract **per supplier**, so a JV contract appears once per member (347 contracts) |
| `organisation`, `organisation_alias` | `firm` (5,135), `supplier`, `supplier_entity` | Have; matching is by supplier ID only, no name matching and no review list |
| `contract_party` | inside `contract_award` | Partial |
| `milestone`, `bid`, `amendment` | none | Missing (STEP) |
| `notice_obs` | `notices` (raw), `notice_m` (12,185; 348 with version > 1), `notices_history` | Partial: versions kept from 2026-11-11 on; the duplicated `notice_id` was removed (piece 5) |
| `award_obs` | `contract_award` (as of 1–5 Nov 2026) | Partial: FY2020 onward only; FY2001–2016 (DS01004, about 232,000 rows) not loaded; no history of earlier as-of dates |
| `plan_version`, `plan_activity_obs` | none | Missing |
| `rating_obs` | `rating_check`, `procurement_check` (derived) | Partial |
| `indicator_obs` | `cpia`, `wgi`, `fx` | Have |
| `document`, `document_project` | `documents`, `document_m` (386: 150 ISRs, 124 ICRs, 100 restructuring papers, 12 media), `document_project` | Have; one version per document |
| `passage`, `passage_embedding` | `chunk` (29,153), `chunk_vec`, `chunk__semantic` | Have |
| `lesson` | `chunk_tag`, `chunk_problem` (tags, not lesson rows) | Partial |
| Links | `package_icr_link`, `award_supplier`; contracts matched to packages for 183 packages | Partial: no score, method or review columns |
| Standard columns | all 24 serving tables since 2026-11-11 ([foundation.md](foundation.md#standard-columns-as-built)) | Have: source, ref, ingested, as-of, public-from, classification, row hash; versions on `notices_history` and `documents_history` |

Coverage facts that the model must state rather than hide (same measurement):

- Packages with a known tender date: 2,669 after the 2016 Procurement Framework (1 July 2016), 74 before.
- Contracts: all 17,706 are FY2020 or later; FY2017–19 has no public award data.
- 13,821 of 17,706 contract rows carry a resolved supplier.
