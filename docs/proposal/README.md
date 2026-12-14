# Proposed report features

Status: **future ideas, not committed.** Nothing here is built unless a document says so.

These documents propose report features that PRISM does not have yet, or has only in part. They are separate from
[backend/docs/proposal.md](../../backend/docs/proposal.md), which is the technical proposal for the whole platform.

The ideas come from [ChiragLakhanpal/Prism](https://github.com/ChiragLakhanpal/Prism), an earlier build on Databricks.
They are described here in our own words. That repository had no license file when it was read, so ask its authors
before reusing any of its code or text.

## Features

| Order | Feature | Today in PRISM | Rough size |
|---|---|---|---|
| 1 | [Draft, check, export workflow](draft-workflow.md) | Missing | Large |
| 2 | [Footnoted Word file and evidence pack](evidence-export.md) | Partial | Medium |
| 3 | [Review notes on a Procurement Plan](review-notes.md) | Partial | Medium |
| 4 | [Planned dates for every STEP step](step-dates.md) | Partial | Medium |
| 5 | [Suggested PPSD risk rows](ppsd-risk-rows.md) | Partial | Medium |
| 6 | [Project Paper procurement summary](project-paper-summary.md) | Missing | Medium |
| 7 | [Mission brief](mission-brief.md) | Missing | Medium |
| 8 | [Deep research brief](deep-research-brief.md) | Missing | Large |
| 9 | [Field photos in research briefs](research-field-photos.md) | Partial | Small |

Sizes are rough judgements, not estimates from a breakdown of the work. "Today in PRISM" comes from searching the
code and reading the descriptions of the nearest modules, not from a full audit.

The first two come first because every other report needs them.

## Rules every report should keep

- A person checks every report before it can be exported. PRISM sends nothing itself.
- Every sentence a model writes cites a record, and a sentence that fails its check is removed and shown as removed.
- Every number comes from code, never from the model.
- A report says what PRISM could not see.
