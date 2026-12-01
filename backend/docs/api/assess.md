# Assessing a planned package (`/assess`, `/options`)

Given a package you plan to buy, how long awards like it took, what risks follow, and what comparable packages did.
Role: **planner** (the bearer token works). Overview: [README](README.md).

Everything here is **statistics over past packages**, not a promise: `meta.caveats` says so on every answer and
should be shown.

## `GET /options` — the values the form offers

<!-- api:generated GET /options -->

_No parameters and no request body._

<!-- /api:generated -->

Use these to fill dropdowns and to validate input to `/assess`. Verified answer shape (counts from the running data):

```json
{
  "countries": [{"code": "AR", "name": "Argentine Republic", "region": "Latin America and Caribbean"}],
  "sectors": ["Agricultural Extension, Research, and Other Support Activities", "..."],
  "procGroups": [{"code": "GO", "label": "Goods"}, {"code": "CW", "label": "Civil Works"}, "..."],
  "methods": [{"code": "RFQ", "label": "Request for Quotations", "procGroups": ["CW", "GO", "NC"], "n": 2341}, "..."]
}
```

81 countries, 43 sectors, 4 procurement groups (`GO`, `CW`, `CS`, `NC`) and 12 methods at the time of writing. A
method's `procGroups` says which groups it applies to and `n` how many past packages use it.

## `POST /assess` — assess one package

<!-- api:generated POST /assess -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `countryCode` | string | yes | Country of the project, as its code from GET /options (for example KE). |
| `procGroup` | one of `GO`, `CW`, `CS`, `NC` | yes | Procurement group: GO goods, CW civil works, CS consulting services, NC non-consulting services. |
| `methodCode` | string | yes | Procurement method code from GET /options (for example RFB, request for bids). |
| `sector` | string or null | no | Sector of the project, as listed by GET /options (optional). |
| `estimatedValueUsd` | number or null | no | Estimated contract value in US dollars (optional; sharpens the forecast). |
| `description` | string or null | no | Free-text description of what is bought, used to find similar past packages (up to 2000 characters). |
| `tenderReference` | string or null | no | Bid or contract reference of the tender being planned, so a pilot can compare the forecast with the actual award time. |
| `projectId` | string or null | no | Id of the tracked project the package belongs to, if any; its approval date and size sharpen the forecast. |
| `withPrecedents` | boolean | no | True adds past-experience passages (takes a model call, about 15 seconds); false returns the forecast and risks only. |

<!-- /api:generated -->

`countryCode`, `procGroup` and `methodCode` are required. Optional fields sharpen the answer: `estimatedValueUsd`,
`sector`, a `description` (used to find similar past packages), `tenderReference` (so a pilot can compare the forecast
with the real award later) and `projectId` (a tracked project: its approval date and size are used).
`withPrecedents` (default `true`) adds relevant past-experience passages, which costs a language-model call of about
15 seconds; with `false` the answer comes back in well under a second (verified: 0.11 s).

```
curl -X POST https://<backend>/v1/assess -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"countryCode": "KE", "procGroup": "CW", "methodCode": "RFB", "sector": "Transport",
       "estimatedValueUsd": 5000000, "description": "Rehabilitation of 40 km of rural roads", "withPrecedents": false}'
```

A real answer, shortened:

```json
{
  "timeline":   {"metric": "tender_to_award_days", "scope": "Civil Works via RFB", "n": 217,
                 "median": 112.0, "p25": 67.0, "p75": 232.0, "p90": 342.0},
  "prediction": {"basis": "model", "days_p50": 101, "days_p90": 342, "p90_basis": "historical", "p_long": 0.23},
  "risks":      [{"id": "long-cycle", "label": "Award takes longer than 6 months", "level": "high", "basis": "statistic",
                  "detail": "35% of 217 comparable packages took more than 180 days from tender notice ...",
                  "evidence": [{"kind": "package", "ref": "P160739/MV-MEE-158461-CW-RFB", "label": "..."}],
                  "stage": "bidding"}],
  "stages":     [{"key": "plan", "label": "Plan and prepare documents", "median": null, "p90": null, "n": 0, "scope": null}],
  "governance": [{"indicator": "business_regulatory_env", "year": "2025", "value": "4.0"}],
  "wgi":        [{"indicator": "control_of_corruption", "year": "2025", "value": "-0.86"}],
  "similarPackages": [{"packageId": "P158099/PK-PTEG-238517-CW-RFB", "projectId": "P158099", "projectName": "...",
                       "countryCode": "PK", "method": "RFB", "description": "Rehabilitation of Roads - ...",
                       "tenderToAwardDays": 125, "valueUsd": 1601333, "rebid": false}],
  "precedents": [],
  "meta": {"source": "live", "generatedAt": "2026-11-23T03:27:21+00:00", "caveats": ["Timeline and risk numbers are statistics over ..."],
           "responseId": "d1a227c218e746d89330c218610fb56d"}
}
```

| Field | Meaning |
|---|---|
| `timeline` | How many days past comparable packages took from tender notice to award: the count `n`, the `median` and the 25th, 75th and 90th percentiles; `scope` says what "comparable" meant (here civil works by request for bids). |
| `prediction` | The model's forecast for this package: `days_p50` (median) and `days_p90`, `p_long` (the model's chance that the award takes more than 180 days) and `basis`/`p90_basis`, which say whether a number comes from the model or from the historical spread. |
| `risks` | Flags with a `level`, a plain `label`, the `detail` behind it, the `evidence` (packages, reports or indicators it rests on) and the `stage` of the process it belongs to. |
| `stages` | The four stages of a procurement, in order: `plan` (plan and prepare documents), `bidding` (advertise, bids and evaluation), `signing` (award to contract signing) and `contract` (contract to completion), each with the median and 90th percentile days past packages took and how many (`n`); a stage with no data has nulls (the planning stage is not timed). Risks name the stage they bite on. |
| `governance`, `wgi` | The country's governance indicators behind the risks: `governance` holds the World Bank's CPIA scores (for example `business_regulatory_env`), `wgi` the Worldwide Governance Indicators (for example `control_of_corruption`). Each has `indicator`, `year` and `value`. |
| `similarPackages` | The nearest past packages by description, with their real award times. Empty when the embeddings server is down (the rest of the answer stands). |
| `precedents` | Passages from past reports about similar experience; empty when `withPrecedents` is `false`. |
| `meta` | `caveats` to show with the answer, and a `responseId` for feedback. |

Errors: **400** `{"error": "invalid request", "detail": [{"loc": ["body", "procGroup"], "msg": "Field required"}, ...]}`
(verified). Each call is recorded for the Quality page against a pseudonymous id of the caller.

## `POST /assess/goal` — which set-ups met a target time

<!-- api:generated POST /assess/goal -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `countryCode` | string | yes | Country of the project, as its code from GET /options (for example KE). |
| `procGroup` | one of `GO`, `CW`, `CS`, `NC` | yes | Procurement group: GO goods, CW civil works, CS consulting services, NC non-consulting services. |
| `methodCode` | string | yes | Procurement method code from GET /options (for example RFB, request for bids). |
| `sector` | string or null | no | Sector of the project, as listed by GET /options (optional). |
| `estimatedValueUsd` | number or null | no | Estimated contract value in US dollars (optional; sharpens the forecast). |
| `description` | string or null | no | Free-text description of what is bought, used to find similar past packages (up to 2000 characters). |
| `tenderReference` | string or null | no | Bid or contract reference of the tender being planned, so a pilot can compare the forecast with the actual award time. |
| `projectId` | string or null | no | Id of the tracked project the package belongs to, if any; its approval date and size sharpen the forecast. |
| `withPrecedents` | boolean | no | True adds past-experience passages (takes a model call, about 15 seconds); false returns the forecast and risks only. |
| `targetDays` | integer | yes | Goal: award within this many days of the tender notice (7 to 2000). |
| `maxLots` | integer | no | How many lots to compare, 1 to 10 (default 4). |

<!-- /api:generated -->

Everything `/assess` takes, plus `targetDays` (7 to 2000: awarded within this many days of the tender notice) and
`maxLots` (1 to 10, default 4: how many lots to compare). It answers which procurement methods, and how many lots, met
the target most often in the past.

```
→ {"target": {"days": 150},
   "options": [{"method": "RFB", "methodLabel": "Request for Bids", "lots": 1, "lotValueUsd": null, "n": 30,
                "scope": "CW via RFB, Eastern and Southern Africa", "share": 0.433, "medianDays": 176, "p90Days": 342,
                "modelMedianDays": 99, "modelOver180": 0.213}],
   "caveats": ["Packages set up this way were awarded faster in the past; that does not show ...", "..."],
   "note": "Give an estimated value to compare splitting the package into lots."}
```

`share` is the part of comparable packages with that set-up that met the target; `n` how many there were. Without an
`estimatedValueUsd` only the one-lot case is compared (`note` says so). Present it as past experience; `caveats` states
that a different set-up does not by itself make this package faster. (A real call, shortened.)
