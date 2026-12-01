# Predicted timeline for a package being planned (`/timeline-predictions`)

How long a package that is still in **planning** will take, and the dates if you know when its tender will start. Role: **planner** (the bearer
token works). Overview: [README](README.md).

For a package that is **already in the data** use [`GET /packages/{id}`](packages.md) (its own status and forecast). For one under way,
[`/monitoring/forecast`](monitoring.md) works, but **not for a start date in the future**: with a future `tenderStart` it answers meaningless numbers
(a negative elapsed time). Use this endpoint instead.

## `POST /timeline-predictions` — predict the timeline

<!-- api:generated POST /timeline-predictions -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `countryCode` | string | yes | Two-letter World Bank country code, e.g. KE |
| `procGroup` | one of `GO`, `CW`, `CS`, `NC` | yes | GO goods, CW civil works, CS consulting services or NC non-consulting services |
| `methodCode` | string | yes | Procurement method code, e.g. RFB (see GET /v1/options) |
| `sector` | string or null | no | Sector as GET /v1/options lists it; sharpens the prediction |
| `estimatedValueUsd` | number or null | no | Estimated contract value in US dollars; sharpens the prediction |
| `description` | string or null | no | What is bought, in a sentence or two; used to find similar past packages |
| `projectId` | string or null | no | The project the package belongs to, if it is a tracked one: its approval date and size sharpen the prediction |
| `plannedTenderStart` | string (date) or null | no | When the tender notice is planned (YYYY-MM-DD). With it the answer gives dates; without it only durations |

<!-- /api:generated -->

Send what you know about the package. `countryCode`, `procGroup` and `methodCode` are required (the values are in [`GET /options`](assess.md));
`estimatedValueUsd`, `sector`, `description` and `projectId` each sharpen the prediction; `plannedTenderStart` (`YYYY-MM-DD`) adds the dates.

```
curl -X POST https://<backend>/v1/timeline-predictions -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"countryCode": "KE", "procGroup": "CW", "methodCode": "RFB", "estimatedValueUsd": 5000000,
       "description": "Rehabilitation of 40 km of rural roads", "plannedTenderStart": "2027-03-01"}'
```

A real answer (about 1.3 s), shortened:

```json
{
  "plannedTenderStart": "2027-03-01",
  "award": {"typicalDays": 101, "slowDays": 342, "chanceOver180Days": 0.23, "basis": "model", "slowBasis": "historical"},
  "comparable": {"scope": "Civil Works via RFB", "n": 217, "median": 112.0, "p25": 67.0, "p75": 232.0, "p90": 342.0},
  "stages": [
    {"key": "plan", "label": "Plan and prepare documents", "typicalDays": null, "slowDays": null, "n": 0, "scope": null},
    {"key": "bidding", "label": "Advertise, bids and evaluation", "typicalDays": 112.0, "slowDays": 342.0, "n": 217, "scope": "Civil Works via RFB"},
    {"key": "signing", "label": "Award to contract signing", "typicalDays": 6.5, "slowDays": 49.0, "n": 364, "scope": "Civil Works via RFB"},
    {"key": "contract", "label": "Contract to completion", "typicalDays": 270.0, "slowDays": 605.0, "n": 699, "scope": "Civil Works via RFB"}
  ],
  "milestones": [
    {"name": "Tender notice",   "typicalDate": "2027-03-01", "slowDate": "2027-03-01"},
    {"name": "Award",           "typicalDate": "2027-06-10", "slowDate": "2028-02-06"},
    {"name": "Contract signed", "typicalDate": "2027-06-17", "slowDate": "2028-02-13"},
    {"name": "Contract end",    "typicalDate": "2028-03-13", "slowDate": "2028-11-09"}
  ],
  "caveats": ["Timeline and risk numbers are statistics over historical World Bank procurement ...", "Flags marked 'model' come from gradient-boosted trees ..."]
}
```

- **`award`**: `typicalDays` is the predicted time from **tender notice to award**; `slowDays` is the slow case (9 in 10 comparable packages were faster);
  `chanceOver180Days` is the model's chance of more than 180 days. `basis` says whether the number comes from the trained **model** (which uses the
  value, sector, description and project when you give them) or, when there is no model for this package, the **historical** median. Verified: `basis: "model"` for
  the example, and a plain goods-by-quotations package without a start date answered 36 typical and 102 slow days.
- **`comparable`**: the past packages it is compared with: what "comparable" meant (group and method), how many, and their median, quarters and 90th percentile.
- **`stages`**: the four stages with typical and slow lengths. The planning stage is not timed (null).
- **`milestones`**: only when `plannedTenderStart` is given: tender notice, award, contract signed and contract end. **Typical**: award = start + typical days;
  signed = award + the typical award-to-signing time; end = signed + the typical contract duration. **Slow**: only the tender-to-award stage is lengthened
  (to `slowDays`); the later stages stay typical, because adding every stage's 90th percentile would describe a case almost nobody sees.
  A milestone with no data behind it (for example no contract duration) is left out, not guessed.
- **`caveats`**: plain sentences to show with the answer. Without `plannedTenderStart` one says there are durations but no dates.
- **No comparable past packages** (a rare group and method): `award` and `comparable` are `null` and a caveat says so.

It is a **statistic over past World Bank packages, not a promise**: holidays, the client's own approval times and anything specific to the package are not in it.
Round days up from half a day (6.5 days is 7). The lessons and risks from [`/assess`](assess.md) are not included here (they need a model call).

Errors: **400** `{"error": "invalid request", "detail": [...]}` for a missing or invalid field, for example a one-letter country code or a group other than
`GO`, `CW`, `CS`, `NC` (verified); **401** without credentials (verified).
