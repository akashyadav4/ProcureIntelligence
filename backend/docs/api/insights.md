# Watch-list, alerts and recommendations (`/insights`)

Each planner's own watch-list and the alerts it produces, recommendations for a planned package, and an award-time
trend. Role: **planner** (the bearer token works; it has its own watch-list and alerts, under the account `api-token`).
Overview: [README](README.md).

## The watch-list

A watch-list says what a planner wants to hear about. It is a map from a **kind** to a list of values; the kinds are
`region`, `country`, `sector`, `proc_group`, `method` and `project` (verified). When something that matches changes
in the data, an alert is made. The list is **per user**: a planner sees and changes only their own.

### `GET /insights/watch`

<!-- api:generated GET /insights/watch -->

_No parameters and no request body._

<!-- /api:generated -->

```
→ {"watch": {"region": [], "country": [], "sector": [], "proc_group": [], "method": [], "project": []},
   "kinds": ["region", "country", "sector", "proc_group", "method", "project"]}
```

### `PUT /insights/watch` — replace the watch-list

<!-- api:generated PUT /insights/watch -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `watch` | object | yes | What to watch, by kind: region, country, sector, proc_group, method or project, each a list of values |

<!-- /api:generated -->

Send the whole list, `{"watch": {"country": ["KE"], "method": ["RFB"]}}`. Answer: the saved list (verified: the kinds not
sent come back empty). **400** `{"error": "unknown watch kinds ['countries']; one of region, country, sector, proc_group, method, project"}`
for an unknown kind (verified).

## Alerts

### `GET /insights/alerts`

<!-- api:generated GET /insights/alerts -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `limit` | query | integer | no, default `50` | The most alerts to return, 1 to 200 (clamped). |

<!-- /api:generated -->

The caller's alerts, newest first, at most `limit` (1 to 200, default 50): `{"alerts": [...], "unread": 0}`. With nothing on
the watch-list the list is empty (verified). *(An alert's own fields are from the code only, `insights/alerts.py`; none
existed to show.)*

### `POST /insights/alerts/read` — mark as read

<!-- api:generated POST /insights/alerts/read -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `ids` | array of string or null | no | The alert ids to mark read; leave out or send null to mark them all |

<!-- /api:generated -->

`{"ids": ["..."]}` marks those alerts read; `{"ids": null}` (or no `ids`) marks all. Answer: the alerts list as above, with
the new `unread` count (verified with an empty list of ids).

## Recommendations

### `POST /insights/recommendations` — advice for a planned package

<!-- api:generated POST /insights/recommendations -->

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

The same body as [`/assess`](assess.md). It assesses the package, then offers method alternatives from the statistics and,
for each flagged risk, what past projects did (with citations). **Slow: about 30 seconds in the test below, and up to a
minute** when risks need an answer each; set a client timeout of at least 90 s. It uses the language model.

A real answer, shortened (with `withPrecedents: false`):

```json
{"recommendations": [
   {"kind": "method", "id": "method:RFQ", "title": "Consider Request for Quotations if the package qualifies",
    "text": "In comparable civil works packages, Request for Quotations ...",
    "note": "Which methods a package may use depends on its value ...", "basis": "statistic", "citations": []}
 ],
 "meta": {"source": "live", "generatedAt": "2026-11-23T03:32:54Z", "caveats": ["Recommendations come only from the statistics and ..."],
          "responseId": "eb25e3d6afb24664926c1a5df904f627"}}
```

`kind` is `method` (an alternative method, from statistics) or `mitigation` (what to do about a risk, with `citations` like
`/ask`'s). Each is logged as a response with a `meta.responseId`. To record that the planner **accepted or dismissed** one, send a
[`/feedback`](feedback.md) call for that `responseId` whose `comment` is exactly `accepted recommendation <id>` or
`dismissed recommendation <id>` (for example `accepted recommendation method:RFQ`); the history below reads those comments
(`insights/history.py`). Which `rating` value the planner app sends with it is not in this repo, so not verified here. Show
`meta.caveats` with the recommendations.

### `GET /insights/recommendations/history` — what the planner decided

<!-- api:generated GET /insights/recommendations/history -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `limit` | query | integer | no, default `50` | The most items to return, 1 to 200 (clamped). |

<!-- /api:generated -->

`limit` 1 to 200 (default 50). Answer: `{"items": [...], "totals": {"method": {"shown": 2, "accepted": 2, "dismissed": 0}, "mitigation": {"shown": 4, "accepted": 1, "dismissed": 0}}}`
(verified): the planner's own past recommendations with their decisions, and counts of shown, accepted and dismissed over
**everyone's** answers.

## Trend

### `GET /insights/trend` — award time by tender year

<!-- api:generated GET /insights/trend -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `procGroup` | query | string | yes | Procurement group: `GO` goods, `CW` works, `CS` consulting services or `NC` non-consulting services. |
| `methodCode` | query | string or null | no | Narrow to one procurement method, for example `RFB`. |
| `countryCode` | query | string or null | no | Narrow to one country code, for example `KE`. |

<!-- /api:generated -->

`procGroup` is required; `methodCode` and `countryCode` narrow it. A real answer, shortened:

```json
{"series": [{"year": 2018, "median_days": 276.0, "long_share": 1.0, "n": 8, "incomplete": false}],
 "scope": {"procGroup": "CW", "method": "RFB", "country": null, "label": ""}, "minN": 5}
```

`scope` shows what was **actually used**: in this call `countryCode=KE` was sent and `scope.country` came back `null`, so the
country filter was not applied (likely too few packages; not confirmed in the code). Always read `scope` and `minN` (years
with fewer packages than `minN` are not trustworthy). Years marked `incomplete` are recent tenders not all awarded yet.
**400** `invalid request` when `procGroup` is missing (verified).
