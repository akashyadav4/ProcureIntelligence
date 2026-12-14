# Project Paper procurement summary

Status: future idea. Build order: 6. Rough size: medium.

## What it does

Drafts the procurement summary of a Project Paper in three parts:

1. the current Procurement Plan, with counts of activities;
2. the implementing agency's track record;
3. the main risks, taken from PPSD rows a person has already checked.

A part with nothing to draw on says so.

## Who uses it

A World Bank procurement specialist.

## What PRISM has today

No report of this kind. PRISM reads "Project Paper" documents as a source (`procintel.ingestion.supervision`), which
is a different thing.

## What is missing

- An implementing agency track record.
- Plan-wide counts ([review notes](review-notes.md)).
- Checked PPSD rows ([PPSD risk rows](ppsd-risk-rows.md)). Build this report after those two.

## Data and layer

Plan activities (silver), agency track record (gold), checked drafts (app store).
