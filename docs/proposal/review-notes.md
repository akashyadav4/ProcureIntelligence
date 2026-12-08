# Review notes on a Procurement Plan

Status: future idea. Build order: 3. Rough size: medium.

## What it does

Turns a check of a Procurement Plan into written review notes in one action: a table of activities and, for each one
that needs a look, a note with its evidence. Activities with nothing to flag get no note.

## Who uses it

A World Bank procurement specialist reviewing a borrower's plan.

## What PRISM has today

- `procintel.plancheck`: reads an uploaded plan, finds one package, and runs a checklist (Pass, Flag or Not
  checkable) with quotes from the plan and facts from past packages.
- `procintel.packages.actions`: what to do about one package before its plan is final.

## What is missing

- Checking a whole plan, all activities at once. Today the check is for one package.
- Written notes from the flags, with each sentence checked.
- Ordering activities by how much attention they need.
- Export through the [draft workflow](draft-workflow.md).

## Data and layer

| Need | Layer |
|---|---|
| Plan files as published | bronze |
| Plan versions, activities and steps as typed rows | silver |
| Flags per activity | gold |

Today the latest public plan is read when asked and not stored (`procintel.packages.plan_source`). Stored plan
versions are the main data work.
