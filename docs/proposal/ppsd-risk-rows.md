# Suggested PPSD risk rows

Status: future idea. Build order: 5. Rough size: medium.

## What it does

The user picks risks shown for a package. PRISM drafts matching risk rows for the borrower's Project Procurement
Strategy for Development (PPSD), each citing the completion reports behind it. The user then names an owner and a
rating for each row; both are required before export.

## Who uses it

A World Bank procurement specialist.

## What PRISM has today

`procintel.packages.lessons` returns a package's risks, each with its records, and lessons with the report passage
they come from. A risk with no record behind it is already marked as uncited.

## What is missing

- Selecting risks and keeping the selection.
- The rows in the shape of the PPSD risk table, written and checked.
- Owner and rating fields, as holds on export ([draft workflow](draft-workflow.md)).
- Confirming the current PPSD guidance and its template.

## Data and layer

Risk evidence and lessons (gold), from report passages (silver).
