# Phases: how the data layer grows

What the data layer has to hold, load and prove in each PRISM phase, from the foundation we build now to the wider
rollout. Draft for review, 2026-11-11.

**How to read this page.** Each phase has two parts:

- **From the PRISM documents:** the phase, who uses PRISM, how long it runs and the gate to move on. These are
  quoted from the deck (roadmap slide), the Agile documentation (releases, sprints, gates, stories) and Capabilities
  and User Stories (release-to-phase map). The documents themselves call the gates "proposals to agree with the
  team and the procurement unit".
- **Data work (proposed):** what the data layer needs for that phase. This is our reading of those documents
  together with the [data model](data-model.md), [layers](layers-and-catalog.md) and
  [sources and contracts](sources-and-contracts.md). It is a plan to agree, not something any document fixes.

## Two schedules, one plan

The documents describe the same path in two ways: the deck counts **phases** (who uses PRISM), the Agile
documentation counts **releases and gates** (what is built). Capabilities and User Stories (9 Nov 2026, the latest)
ties them together, and this page follows it.

| Phase (deck) | Release (Capabilities) | Sprints and gate (Agile) | Who uses it |
|---|---|---|---|
| — Foundation (this repository, now) | — | Before Sprint 0 | Our team only |
| Phase 0 · Pre-pilot, 2–3 weeks | R1 · Pilot MVP (first half) | Sprint 0 (Ready check), Sprints 1–5 = Release 0 → **Gate A** | PRISM team |
| Phase 1 · Shadow, 4–6 weeks | R1 · Pilot MVP (second half) | Sprints 6–9 = Release 1 → **Gate B** | 5–10 procurement specialists, 2–3 countries |
| Phase 2 · Assisted planning, 1 quarter | R2 · Assisted planning | Sprints 10–15 = Release 2 → **Gate C** | Pilot task teams, one region |
| Phase 3 · Wider rollout, ongoing | R3 · Wider rollout | Releases 3 and 4 | More regions, managers, senior reviewers; implementing agencies later |

Where the schedules differ: the Agile documentation's Release 0 is a build stage with no users, while the deck's
Phase 0 already logs users and response times. Here, Phase 0 covers both: the team builds Release 0 and uses it
itself.

One rule from the Agile documentation shapes every phase: **"the pilot limits who uses the tool, not which data it
reads."** Public data covers every region from the start; what grows phase by phase is internal data, sensitivity
and the number of sources.

```mermaid
flowchart LR
    F["Foundation<br/>(now)<br/>seam · contract v0<br/>standard columns"]
    P0["Phase 0 · Pre-pilot<br/>Release 0<br/>all public sources<br/>under contracts"]
    P1["Phase 1 · Shadow<br/>Release 1<br/>active projects,<br/>freshness, access"]
    P2["Phase 2 · Assisted planning<br/>Release 2<br/>STEP, plans,<br/>internal sources"]
    P3["Phase 3 · Wider rollout<br/>Releases 3-4<br/>all regions,<br/>two-way STEP"]
    F -->|"local seam works"| P0
    P0 -->|"Gate A"| P1
    P1 -->|"Gate B"| P2
    P2 -->|"Gate C +<br/>STEP access"| P3
```

## Foundation (now, before Sprint 0)

**Purpose.** Lay the parts every later phase plugs into, using the data we already have locally, so that moving
to Databricks later is a setting and not a rewrite.

**Data work:** built on branch `data-foundation` (2026-11-11); status and verification in [foundation.md](foundation.md).

| Work | Done when |
|---|---|
| Data source seam (`local`, then `parquet`, then `databricks`) | The backend reads through the seam with no change in answers; the same contract tests pass on `local` and `parquet` |
| Serving contract v0, describing today's tables | Every table the backend reads has its columns, types and key written down and checked |
| Standard columns (`_source`, `_as_of`, `_public_from`, `_classification` …) | Present and filled on the tables in contract v0 |
| Keep every version of notices and documents | 348 notices with version > 1 keep all versions; the duplicated `notice_id` is resolved |
| A first coverage report | Rows per source and year, the 2016 break, known gaps named |

**Depends on:** nothing outside this repository. The Databricks source can be tried against the demo workspace
(demo data only).

## Phase 0 · Pre-pilot (Release 0, Sprints 0–5)

**From the PRISM documents.** Build the MVP; log users, packages and response times; set baselines (time to
prepare a plan, months of warning before an extension). Sprint goals: "land every source and build the
yardstick", "parse, match and measure coverage", "link the graph", "first models and numbers that can be trusted".
**Gate A** (end of Sprint 5): 98%+ supported claims and 70%+ risk-factor recall on the gold set; models beat the
lookup table; NFR-02 to NFR-04 pass. The deck's gate: golden sets pass, logging works.

**Data stories it names:** US-001 environments and Unity Catalog (dev, staging, production); US-002 CI/CD with
tests; US-003 observability; US-101 to US-108 ingest contract awards, projects, notices, disbursements, documents,
IEG ratings and lessons, CPIA and WGI, the guidance corpus; US-109 data quality and coverage report; US-201 match
notices to awards; US-301 to US-304 parsing, section-aware chunking, tags; US-501 the gold set.

**Data work (proposed):**

| Work | Done when (from the story, where one exists) |
|---|---|
| Real Databricks workspace: catalogs `prism_dev`, `prism_staging`, `prism_prod`, schemas bronze/silver/gold/ops/ml | Environments live (US-001); our backend's `databricks` source reads `prism_dev` gold |
| Source registry with the ten Agile source groups as descriptors | Each group has a descriptor, a data contract and a mapping |
| Bronze loads for every public source group, every region | Row counts match the source API; reruns add no duplicates (US-101) |
| Silver: core entities, observations, links with scores | Project ID unique, never null (US-102); every notice-to-award match scored, open tenders kept (US-201) |
| Contract awards FY2001–2016 (DS01004, about 232,000 rows) added beside FY2020 on | Both datasets in `award_obs`; FY2017–19 named as a gap |
| Document versions and passages with page, section and quality score | Every catalogue row has a file or a reason (US-105); chunks never cross sections (US-302) |
| Gold v1: package view, timeline comparables, passage index, lessons, profiles, indicators, coverage | The serving contract moves from today's table names to gold names; contract tests pass |
| Point-in-time view | Model training and the gold set use only data public before each package's notice date |
| Coverage and quality report | Coverage per source, project and language; every gap becomes a backlog item (US-109) |

**Depends on:** D1 (the real workspace), D3 (who builds silver and gold), D4 (classification labels).

## Phase 1 · Shadow (Release 1, Sprints 6–9)

**From the PRISM documents.** Specialists use PRISM beside their real work in 2–3 countries. Sprint goals:
"pilot-ready: app, access, active projects; translation test", "fix what users hit; deepen the evidence",
"conflicting sources side by side". **Gate B** (end of Sprint 9): 80%+ top-five relevance; **zero supplier
misattribution**; median planning time below baseline; NFR-01 and NFR-12 pass. The deck's gate: 60%+ rate answers
useful, 5% or fewer citations flagged. Stop rule: a faithfulness incident, or under 40% useful for two weeks,
pauses the phase.

**Data work (proposed):**

| Work | Why this phase |
|---|---|
| Daily loads with freshness checks against each contract | Active projects are in use; Capabilities asks for data within 24 hours |
| Supplier matching with a review list; every debarment match reviewed by a person | Gate B requires zero supplier misattribution |
| Classification tags, row filters and column masks on | Real users with different roles now read the data |
| Conflicting evidence kept side by side (self-rated ISR vs independent ICR/IEG) | Sprint 8 demo; `rating_obs` keeps both, never merges them |
| Withdrawn or corrected records close their version and flag answers that cited them | A wrong citation in front of a user counts against the gate |
| Feedback and flagged citations linked back to the rows and passages they point at | So a flagged citation becomes a data fix, not only a model fix |
| Pilot-country depth: every ISR and plan for active projects in the 2–3 countries | The pilot needs complete evidence where it is used |

**Depends on:** the pilot countries being named; access rules agreed with the data owners.

## Phase 2 · Assisted planning (Release 2, Sprints 10–15)

**From the PRISM documents.** Task teams plan real packages with PRISM in one region. Sprint goals: "automate the
loop" (new ICR lessons in briefs within a week), plan-level briefs and criteria checks, a regional view, fresher
models, "harden for scale; change alerts". **Gate C** (end of Sprint 15): 60%+ weekly active users; calibration 75
to 85%; north star reported weekly; borrower access decided; NFR-05, NFR-09, NFR-13 pass. The deck's gate: beats
the median on 30 or more real awards; **STEP access agreed**. French and Spanish test questions must pass before
this phase.

**Data work (proposed):**

| Work | Why this phase |
|---|---|
| STEP extracts: activities, stage dates, bids, amendments, supplier IDs | Fills `milestone`, `bid`, `amendment`; real package IDs mapped through `id_map` so old keys keep working |
| Procurement plan versions parsed into `plan_version` and `plan_activity_obs` | Plan-level briefs and checks compare one version with the last |
| Change events on silver (rating changed, plan changed, contract amended) | Change alerts on saved briefs and followed projects |
| Incremental reads on the data source and sync | Fresher models and alerts without full reloads |
| Internal and Official Use Only sources added, with their contracts and tags | Assisted planning needs internal evidence; access stays enforced at query time |
| French and Spanish documents parsed and tagged by language | Language coverage is a condition for this phase |
| Load tests on gold and the serving store | Sprint 14 "harden for scale" |

**Depends on:** D2 (STEP access), D5 (the package key before STEP), sign-off from the data owners (finance, STEP).

## Phase 3 · Wider rollout (Releases 3 and 4)

**From the PRISM documents.** More regions, then managers and senior reviewers, then implementing agencies; a
public view of closed projects later. Agile Release 4 items: US-113 two-way STEP integration ("brief opens from
STEP and links back"), US-609 scale to all regions ("same pipelines, per-region gold sets"). Review: a quarterly
check of quality and fairness by region. Not planned now: borrower or supplier users, automated changes in STEP.

**Data work (proposed):**

| Work | Why this phase |
|---|---|
| Per-region gold sets and accuracy reported by region | Same pipelines, per-region gold sets (US-609); quarterly fairness check |
| More of the 68 inventoried sources, added as descriptors | Adding a source is configuration, not core code |
| Real-time and geospatial sources through the fourth pathway | Defined in the design, built only when a use needs it |
| Serving store moved to Postgres, or gold read directly, at scale | Decision D6 |
| A public view of closed projects, built from public-only gold | Classification already on every row makes this a filter, not a copy |
| Two-way STEP links | PRISM recommends; it never writes to STEP |

**Depends on:** D6 (serving store at scale), decisions on borrower access (Gate C).

## What carries through every phase

- The same four kinds of table, the same keys and the same standard columns. Phases add rows and sources, never a
  new model.
- The same contract tests for every data source. Moving from `local` to `databricks`, or from `prism_dev` to
  `prism_prod`, is a setting.
- Nothing is overwritten, so the point-in-time view and audits work for any date in any phase.
- PRISM recommends and never acts; it never ranks suppliers; a person reviews every low-confidence match against
  the debarment list.

## Open decisions by phase

| Decision | Needed by |
|---|---|
| D1 · Access to the real Databricks workspace | Phase 0 |
| D3 · Who builds silver and gold | Phase 0 |
| D4 · Classification labels | Phase 0, enforced from Phase 1 |
| D2 · STEP access | Phase 2 (the deck makes it part of Gate C) |
| D5 · The package key before STEP | Phase 2 |
| D6 · The serving store at scale | Phase 3 |

The decisions are described in the [README](README.md#open-decisions).
