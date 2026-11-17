# Contracts

Written definitions of the data the backend depends on, checked in code.

- `serving/<version>/` is the **serving contract**: every table the backend reads, with its description, the module
  that builds it, its key, a minimum row count and its columns (DuckDB type names). One file per topic.
  `PROCINTEL_SERVING_CONTRACT` picks the version (default `v0`). Every data source must pass it
  (`python -m procintel.datasource.contract --source <name>`), and the sync refuses data that fails.
- `v0` describes today's table names (2026-11-11). Phase 0 adds `v1` with the gold table names
  ([docs/data/layers-and-catalog.md](../docs/data/layers-and-catalog.md)); a breaking change always goes in a new version.
- `_standard.yaml` lists the standard columns every table of the version carries (source, ref, ingested, as-of,
  public-from, classification, row hash); the checker requires them on every table. Added to `v0` on 2026-11-11, before
  anything consumed `v0`.
- `known_issues` names a problem that is accepted for now. The checker reports it as *known*, never as a pass, and warns
  when the problem is gone so the entry is removed.

Per-source contracts (freshness, value ranges, row counts against the source) come with the source registry in Phase 0
([docs/data/sources-and-contracts.md](../docs/data/sources-and-contracts.md)).
