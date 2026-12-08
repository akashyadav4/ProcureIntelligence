# Deep research brief

Status: future idea. Build order: 8. Rough size: large.

## What it does

Reports what is happening on the ground at a project, from public sources outside World Bank records and from the
Bank's own narrative. The brief has a headline, the picture, what it means for contracts, dated developments, notes
by site, quoted voices, questions to take to the agencies, and what the run could not see.

Every sentence is checked against the items it cites. A source that fails or refuses is reported as not reached; it
does not fail the run.

## Who uses it

World Bank staff preparing for a review or mission.

## Sources the earlier build read

News (GDELT and outlet feeds), social posts (Mastodon), agency statements, procurement notices, the Inspection Panel,
sanctions lists, supervision report narrative, site conditions and satellite imagery.

## What PRISM has today

No outside research. It has source connectors (`procintel.pipeline`), which could carry new sources, and cited
answers (`procintel.answering`).

## What is missing

- A reader per source, with pacing and a cache.
- Deciding whether an item is really about the project.
- The brief writer and its checks.
- Storing runs, items and briefs.

## Before starting

- Check each source's terms of use.
- Outside text is untrusted: it must never be treated as instructions to the model.
- Social posts and news can name private people. Decide what is kept.
- Agree a cost limit per run.

## Data and layer

Fetched items as received (bronze), matched and cleaned items (silver), briefs (app store).
