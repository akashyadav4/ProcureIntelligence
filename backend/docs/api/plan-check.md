# Plan check (`/packages/{id}/plan-check`, `/plan-checks`)

Review a procurement plan **that someone provides** for one package against a checklist, and get back Pass, Flag or Not checkable for
each check with a short reason and the evidence. Role: **planner** (the bearer token works). Overview: [README](README.md).

It is a **review aid**: the Bank procurement specialist checks the evidence and decides what to recommend. It does not apply the
Procurement Regulations (no rules table yet) and does not read STEP; the plan comes from the user.

## How it works

1. **The plan comes in** as a file (PDF, Word, text, Markdown, HTML or CSV, up to 50 MB) or as pasted text. Nothing is stored.
2. **The package is found in it.** A plan is for a whole **project** and can hold hundreds of packages (real plans we tried ran to 3.5 million
   characters), so the call finds the package's row by its **activity reference** (the part of the package id after the slash, as STEP
   writes it), then by the number inside it, then by how much of its description a stretch of lines shares. A small plan (up to 30,000
   characters) is read whole. `plan.locatedBy` says which. The plan's general section (dates, period, thresholds) is always read too.
3. **The facts are copied out** (category, method, estimated amount, review type, planned dates, financing, who is responsible, and more), each
   with the exact words it came from. A fact whose words are **not found in the plan is dropped**: the model may not invent. What the plan
   does not state is listed in `missing`.
4. **The plan is compared with history**: the planned time from notice to signature against how long comparable packages took to award (the
   same benchmark as [`/assess`](assess.md)), whether the planned dates are in order, and how common the proposed method is for this kind of
   purchase. These come back as numbered facts, `H1`, `H2`, ...
5. **Each check is judged** and the answer is verified before it is believed (below).

## The checklist

Six checks to start (`GET /plan-checks` returns them):

| Id | Question |
|---|---|
| `scope-clarity` | Is it clear what the government needs to buy? |
| `cost-estimate` | Is there a current estimate for the stated scope? |
| `funding` | Is the planned purchase covered by available funding? |
| `schedule` | Are the necessary steps and realistic dates included? |
| `procurement-approach` | Is the proposed method suitable and explained? |
| `responsibilities` | Is it clear who must do what? |

**It is configurable, without code.** The checks are data: `checks.json` ships with the code, and a file `plan_checks.json` in the data
folder changes, switches off or adds checks (read on every call, so a change applies to the next request):

```json
{"checks": [
  {"id": "funding", "enabled": false},
  {"id": "schedule", "name": "Timeline", "look_for": "Every step has a date, in order, and the total is inside the usual range."},
  {"id": "environment", "name": "Environment", "question": "Is the environmental and social risk dealt with?",
   "look_for": "A safeguards note or a named risk category for this package.", "history": null}
]}
```

An entry with a shipped id changes only the keys given; a new id needs `id`, `name`, `question` and `look_for`; `history` is `null`,
`schedule` or `method` (which history facts the check may use). A bad file is **ignored with the reason** (`overrides` in `GET /plan-checks`,
and in the result's `caveats`). The **wording the model is given** is also editable: the prompts `plan_extract` and `plan_check`
([prompts](prompts.md)), with versions, like the other prompts.

## What a result means, and what is guarded

- **Pass**: clearly met, **always with evidence**: exact words found in the plan, or a comparison with past packages (`H1`...).
- **Flag**: the information is there but falls short, is inconsistent, or looks unrealistic against history; the reason says exactly what.
- **Not checkable**: the plan does not contain what is needed (or only a placeholder), or the long plan has no line for this package.

Checks the code makes **after** the model answers, so a result never claims more than the plan shows:

- a quote that is not in the plan is dropped (whitespace and typographic quotes are ignored, so text a PDF re-flowed still matches);
- a **Pass with no verified quote and no history fact becomes Not checkable**;
- an answer that cannot be read, or a check that fails to run, becomes Not checkable with the reason, and the other checks still run;
- a long plan with no line for the package costs **no model call** and every check is Not checkable.

## `GET /plan-checks` — the checklist

<!-- api:generated GET /plan-checks -->

_No parameters and no request body._

<!-- /api:generated -->

```
→ {"version": "2026-11-23", "overrides": null,
   "checks": [{"id": "scope-clarity", "name": "Scope clarity", "question": "Is it clear what the government needs to buy?", "uses_history": null},
              {"id": "schedule", "name": "Schedule", "question": "Are the necessary steps and realistic dates included?", "uses_history": "schedule"},
              "... 4 more"]}
```

Verified: the six checks, in this order, with `overrides: null`.

## `POST /packages/{package_id}/plan-check` — check a plan

<!-- api:generated POST /packages/{package_id}/plan-check -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`multipart/form-data`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `file` | string or null | no | The plan: PDF, Word, text, Markdown, HTML or CSV, up to 50 MB |
| `text` | string | no | The plan's text, instead of a file |
| `checks` | string | no | Optional: run only these checks, as comma-separated ids from GET /plan-checks |

<!-- /api:generated -->

A **multipart form**: `file` (or `text`, the plan's text) and optionally `checks` (comma-separated ids; the default is every enabled check).
The package id contains a slash; put it in the path as it is. Takes tens of seconds (about 24 s for a 3.4 MB plan, about 9 s for two checks on
pasted text): the facts are extracted, then each check is judged, three at a time.

```
curl -X POST https://<backend>/v1/packages/P151847/MW-LUANAR-330754-GO-RFB/plan-check \
  -H "Authorization: Bearer $TOKEN" -F "file=@plan.pdf"
```

A real answer, for a 3.4 MB public plan (Malawi, Aquafish Centre of Excellence, P151847) and the package "Motor Vehicles", shortened:

```json
{
  "packageId": "P151847/MW-LUANAR-330754-GO-RFB",
  "plan": {"filename": "malawi-luanar-aquafish.txt", "format": "txt", "characters": 3405136, "locatedBy": "reference number", "rowsFound": 1},
  "extracted": {
    "description": {"value": "Motor Vehicles", "quote": "B / Motor Vehicles"},
    "method": {"value": "Request for Bids", "quote": "Request for Bids"},
    "reviewType": {"value": "Post", "quote": "Post"},
    "estimatedAmount": {"value": 535000.0, "quote": "535,000.00"},
    "financing": {"value": "IDA / 71650", "quote": "IDA / 71650"},
    "executingAgency": {"value": "Lilongwe University of Agriculture and Natural Resources (Luanar)", "quote": "Lilongwe University of Agriculture and"},
    "planPeriod": {"value": "May 2017- May 2018", "quote": "Period Covered by this procurement plan: May 2017- May 2018"},
    "category": {"value": null, "quote": ""}, "noticeDate": {"value": null, "quote": ""}, "...": "21 fields in all"
  },
  "missing": ["category", "plannedDates"],
  "checks": [
    {"id": "scope-clarity", "name": "Scope clarity", "question": "Is it clear what the government needs to buy?", "result": "Flag",
     "reason": "The package is described only as \"Motor Vehicles\" (US$535,000), with no number or type of vehicles, no delivery location and no statement of what is delivered.",
     "evidence": [{"kind": "plan", "quote": "Motor Vehicles", "page": null}]},
    {"id": "funding", "name": "Funding", "result": "Flag",
     "reason": "The package row names IDA / 71650 under Component 1, but the plan's general information gives Loan IDA: 58020, so the source of funds is inconsistent.",
     "evidence": ["..."]},
    {"id": "schedule", "name": "Schedule", "result": "Not checkable",
     "reason": "The plan text has no column headings for the dates on this row, so the steps cannot be identified or checked for order.", "evidence": []},
    {"id": "procurement-approach", "name": "Procurement approach", "result": "Pass",
     "reason": "Request for Bids, Open - National, Post review is the usual method for goods (65% of comparable packages, H2).",
     "evidence": [{"kind": "plan", "quote": "Request for Bids", "page": null},
                  {"kind": "history", "fact": "H2", "text": "Among goods packages with a known award time (n=304) the methods used are: Request for Bids 65%, ..."}]},
    "... cost-estimate, responsibilities"
  ],
  "summary": {"pass": 1, "flag": 4, "notCheckable": 1},
  "history": [{"id": "H2", "kind": "method", "text": "Among goods packages ..."}],
  "comparables": [{"packageId": "P151847/MW-MZUNI-330458-GO-RFQ", "reason": "Comparable: ...", "tenderToAwardDays": 48}],
  "caveats": ["A review aid, not a decision: the Bank procurement specialist checks the evidence and decides what to recommend."]
}
```

- **`plan.locatedBy`**: `whole plan`, `reference`, `reference number` or `description` (how the package was found); `null` when a long plan has no line
  for it.
- **`extracted`**: every field the check looks for, with `value` (or `null`) and the `quote` it was taken from. **`missing`**: required facts the
  plan does not state (`category`, `method`, `estimatedAmount`, `reviewType`, `plannedDates`).
- **`checks[].evidence`**: `plan` evidence has the `quote` and, for a multi-page PDF, the `page`; `history` evidence has the fact id (`H1`...) whose text is in
  `history`.
- **`summary`**: counts. There is no overall verdict on purpose.
- **`caveats`**: sentences to show with the result: the review-aid note, facts that were not accepted because their words were not found, and
  why `plan_checks.json` was ignored.

Errors, each `{"error": "..."}` (verified unless noted): **400** `send the plan as a file, or its text in the text field`; **400** `unsupported file type; accepted:
csv, docx, htm, html, md, pdf, txt`; **400** `unknown checks ['nope']; see GET /plan-checks`; **400** for an empty or unreadable file; **404** `no such package`; **401** without
credentials; **413** over 50 MB; **503** `no language model is configured` *(from the code: not called)*.

## Limits to know

- **The plan text goes to the configured language model** (Settings, Models), which on this server is the Anthropic cloud model. If plans must not leave
  the Bank's systems, point the answer model at one that stays inside.
- **Excel is not read yet** (`.xlsx` is refused with the list above): it needs a spreadsheet library we do not ship. Scanned PDFs are not OCR'd for plans.
- **No rules.** The Procurement Regulations' thresholds and the rules edition are not checked (they are not in the data); the checks judge clarity, presence
  and realism against history.
- **Funding availability** is rarely visible in a plan (it names a loan or credit, not what is left), so `funding` is often Not checkable or a Flag for an
  inconsistent source.
- **Flattened tables.** A table copied out of a PDF loses its columns, so dates in unlabeled columns are often not identified (the example above: `schedule` is Not
  checkable). The check says so instead of guessing.
- **A plan with several versions** (the example holds a 2017 and a 2023 plan) can give two different rows for one package; the check says when it sees that.
- **How it was tested.** Four public World Bank plans were downloaded (Iraq P155732, Malawi LUANAR, Indonesia P8711, Micronesia P172225) and are kept outside the
  repository. The full check was run live on the Malawi plan (3.4 MB) for a real package; the Iraq plan is used by a test that finds a package's row; the
  other two were only used to see how big and messy real plans are. The unit tests stub the model.
