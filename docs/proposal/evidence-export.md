# Footnoted Word file and evidence pack

Status: future idea. Build order: 2. Rough size: medium.

## What it does

An export gives the reader a way to verify the report without access to PRISM:

- a Word file in which every citation is a real footnote;
- an evidence pack, as PDF and CSV, listing every source the report cites, whether the author opened it, and any
  reason the author gave for preferring one source over another.

## Who uses it

The author of a report, and whoever receives it.

## What PRISM has today

`procintel.reports.word` builds Word files of a plan and of a package assessment, with the origin of each quoted
lesson. It is built with `python-docx`.

## What is missing

- Real Word footnotes. `python-docx` does not write them, so this needs a small writer or another library.
- The evidence pack as PDF and CSV.
- A record of which sources the author opened.
- Keeping the exported files with the draft ([draft workflow](draft-workflow.md)).

## Data and layer

Reads the draft and the source records it cites (gold). Writes files and an export record to the app store.
