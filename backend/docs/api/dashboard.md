# Dashboard (`/dashboard`)

The home-page numbers: totals, rankings from worst to best, trends, a country-by-method heat map, the mix of problems
found in reports, the records behind each number, and what changed recently. Role: **planner** (the bearer token works).
Overview: [README](README.md).

All figures are statistics over the packages and projects in the data. **Every number can be traced**: a ranking row's
`key` goes to `/dashboard/records` to see the packages or projects behind it. Show the `note` of a measure with it: it
says what is and is not counted (for example that slow tenders never awarded are left out of the delay).

## `GET /dashboard` — everything for the home page, in one call

<!-- api:generated GET /dashboard -->

_No parameters and no request body._

<!-- /api:generated -->

A real answer, shortened:

```json
{
  "summary": {"projects": 157, "countries": 81, "packages": 8601, "awarded": 1546, "median_days": 108.0,
              "long_share": 0.296, "rebid_projects": 28, "amendment_projects": 12},
  "measures": [{"key": "delay", "label": "Median tender-to-award time", "unit": "days", "level": "package",
                "higherIsWorse": true, "note": "Awarded tenders only: slow tenders that were never ...",
                "groups": ["country", "sector", "method"]}],
  "groups": {"country": "Country", "sector": "Sector", "method": "Procurement method"},
  "trends": {"award": [{"year": 2017, "median_days": 198.0, "long_share": 0.579, "n": 19, "incomplete": false}],
             "problems": [{"year": 2023, "per_project": 2.0, "projects": 2}],
             "completeUntil": 2024, "note": "Tenders from after 2024 are not all awarded yet (...)"},
  "problemMix": {"kinds": [{"kind": "weak specifications or design", "passages": 408}], "note": "Problem tags cover part of the passages so far; ..."},
  "fewProjects": 3
}
```

- **`summary`**: headline totals. `long_share` is the share of awarded packages that took more than 180 days (0.296 = 30%).
- **`measures`** lists what can be ranked. Verified keys: `delay`, `long_share`, `rebid`, `amendment`, `procurement_rating`,
  `problems`, `cpia`, `wgi`. `level` says what a row counts (`package`, `project` or `country`), `groups` which groupings
  the measure supports, and `higherIsWorse` which way to sort for "worst first".
- **`trends`**: award time by tender year, and problems per project by year. Years after `completeUntil` are marked
  `incomplete: true`, because their tenders are not all awarded yet: do not read them as improvements.
- **`problemMix`**: how many report passages were tagged with each kind of problem.
- **`fewProjects`**: rows backed by fewer projects than this are flagged `few` in rankings; show them with caution.

## `GET /dashboard/ranking` — one measure, grouped

<!-- api:generated GET /dashboard/ranking -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `measure` | query | string | no, default `delay` | The measure to rank: a `key` from the dashboard's `measures`, for example `delay`. |
| `group` | query | string | no, default `country` | How to group: `country`, `sector` or `method`; each measure supports only some. |

<!-- /api:generated -->

`measure` is a `key` from `measures`; `group` one of that measure's `groups` (default `delay` by `country`).

```
curl -H "Authorization: Bearer $TOKEN" "https://<backend>/v1/dashboard/ranking?measure=delay&group=country"
→ {"measure": {"key": "delay", "label": "Median tender-to-award time", "unit": "days", ...},
   "group": "country", "groupLabel": "Country",
   "rows": [{"key": "MA", "value": 520.0, "n": 3, "projects": 3, "label": "Kingdom of Morocco", "few": false}, ...]}
```

Rows come sorted worst first (by `higherIsWorse`), except that rows flagged `few` go after all the others. `value` is the measure for the group, `n` how many packages (or projects) it rests on,
`few: true` when too few projects stand behind it. **400** `{"error": "unknown measure or group"}` for a key that does not exist (verified), and
`{"error": "<measure> is counted per project, not per <group>"}` for a pairing the measure does not support (from the code:
project measures take `country` or `sector`, country measures only `country`).

## `GET /dashboard/heatmap` — country by method

<!-- api:generated GET /dashboard/heatmap -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `measure` | query | string | no, default `delay` | A package measure: `delay` (award time) or `long_share` (share of long awards). |
| `min_n` | query | integer | no, default `5` | Hide cells based on fewer packages than this. |

<!-- /api:generated -->

`min_n` (default 5) hides cells based on fewer packages. Answer:
`{"measure": {...}, "minN": 5, "cells": [{"country": "3E", "countryLabel": "Eastern and Southern Africa", "method": "INDV", "value": 103.0, "n": 11}, ...]}`
(90 cells with the default). `country` is the code as the data has it; in the example it is `3E`, whose label is a region
(not confirmed why the data holds a region code there). It takes **package measures only** (`delay`, `long_share`): **400**
`{"error": "the heat map shows package measures (award time, long awards)"}` for any other, and for an unknown measure.

## `GET /dashboard/records` — the records behind a number

<!-- api:generated GET /dashboard/records -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `group` | query | string | yes | The grouping of the ranking row: `country`, `sector` or `method`. |
| `key` | query | string | yes | The row's `key` from the ranking, for example `MA`. |
| `measure` | query | string | no, default `delay` | The measure the ranking used, for example `delay`. |
| `method` | query | string or null | no | Only records of this procurement method, for example `RFB`. |

<!-- /api:generated -->

`group` and `key` are required: the grouping and the row's `key` from a ranking (for example `group=country&key=MA`).
`method` narrows to one procurement method. At most 200 records come back. A real answer, shortened:

```json
{"kind": "packages",
 "records": [{"packageId": "P143689/MA-ONEE-P7", "projectId": "P143689", "method": "RFB",
              "description": "Acquisition des compteurs intelligents MT-THT-HT ...", "days": 726,
              "tenderStart": "2019-06-13T00:00:00", "url": "https://projects.worldbank.org/en/projects-operations/..."}]}
```

`kind` says what the records are (`packages` here; project-level measures return projects). **400** `invalid request` when
`group` or `key` is missing (verified), and `{"error": "..."}` for an unknown group or key.

## `GET /dashboard/recent` — what changed lately

<!-- api:generated GET /dashboard/recent -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `days` | query | integer | no, default `14` | How many days back to look, 1 to 90 (clamped). |

<!-- /api:generated -->

`days` is limited to 1 to 90 (a larger or smaller value is clamped, not refused). A real answer, shortened:

```json
{"days": 30, "since": "2026-10-24T03:32:14Z",
 "items": [{"type": "Notice.added", "label": "new procurement notices", "count": 1790,
            "last": "2026-11-06T12:23:59Z", "examples": ["OP00479507"]}],
 "total": 5596}
```

Each item is one kind of change (new notices, updated projects, ...) with how many there were, when the last one
happened and a few example ids.
