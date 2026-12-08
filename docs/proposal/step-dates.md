# Planned dates for every STEP step

Status: future idea. Build order: 4. Rough size: medium.

## What it does

Proposes a planned date for each step of every activity in an implementing agency's plan, based on how long those
steps took before, and exports the rows as a CSV. No model writes this report; the dates are computed.

## Who uses it

A procurement officer at an implementing agency.

## What PRISM has today

- `procintel.packages.plan_table`: planned and actual dates of one package, read from the published plan.
- `procintel.packages.stage_timeline` and `procintel.timeline`: predicted days for the stages of a package.
- `procintel.prediction.stages`: typical stage durations for comparable packages.

## What is missing

- Dating every activity of a plan at once, step by step.
- The officer's own start dates as input.
- The CSV export, with its columns agreed against what STEP accepts.
- A role for agency officers, limited to their own agency.

## Data and layer

Plan activities and step dates (silver), step duration benchmarks (gold).

## Open questions

- Which steps do our data time well enough to date? Steps without data should be left blank, not guessed.
