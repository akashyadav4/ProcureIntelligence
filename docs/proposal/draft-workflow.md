# Draft, check, export workflow

Status: future idea. Build order: 1. Rough size: large.

## What it does

Every report starts as a draft. Its author reads it, opens the sources, marks it checked, and only then can export it.
A draft can also be discarded and restored.

1. Read the facts, with the permissions of the person asking.
2. A model writes from those facts only (some reports need no model).
3. Each sentence is checked against the records it cites.
4. Save. If no sentence passes, nothing is saved.

States: `draft` → `checked` → `exported`, plus `discarded`. Only the author moves a draft on. Some conditions hold a
draft back from export, such as an unresolved disagreement between two sources or a required field left empty.

## Who uses it

Anyone who produces one of the reports in this folder.

## What PRISM has today

- Cited, evidence-checked answers (`procintel.answering`), a likely base for the sentence checks.
- Word export of what the page shows (`procintel.reports.word`) and temporary share links (`reports.shares`).

## What is missing

- A store for drafts, their states, their sources and their exported files.
- One runtime that every report type plugs into, so that none can skip the checks.
- Holds that block export.
- A page that lists drafts, and a page for one draft.
- Teams, so that colleagues see each other's drafts. PRISM's current roles are not enough for this.

## Data and layer

Drafts are application data written by people, not source data. Keep them in their own store (`ops` or an app schema),
outside bronze, silver and gold, so that a data rebuild never touches them.

## Open questions

- Who may see another person's draft?
- Does a draft change when its source data changes, or only warn?
