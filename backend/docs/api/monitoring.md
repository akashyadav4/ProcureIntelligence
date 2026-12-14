# Monitoring ongoing work (`/monitoring`, `/freshness`)

Every project with procurement under way, its packages with a status, and a live forecast for each active package.
Role: **planner** (the bearer token works), except the status-rule routes, which are **admin**. Overview: [README](README.md).

The same numbers appear on the Monitoring screens and in [`/projects`](README.md#projects) (a project's package counts
come from here). Everything is recomputed from the current data on each call; the forecast tables take a few seconds the
first time.

## What a status means

Each package gets one status, checked in this order (the first that applies wins; from `monitoring/status.py`):

| `status` | Meaning | `phase` |
|---|---|---|
| `replaced` | a later package with the same reference and a suffix continues it | none |
| `finished` | its contract has ended (award date + stated duration + margin has passed), or the project ended and an award is recorded | none |
| `active` | awarded and the contract is still running | `contract` |
| `active` | no award yet and open for a normal time | `bidding` |
| `stale` | no award and open far longer than comparable tenders took, or no dates at all, or its project ended with no award | none |

`reason` on a package says in words which rule decided ("no award yet, open 583 days (limit 683)"). Stale packages get no
forecast and stay out of the statistics. The limits are the status rules (admin, below).

## `GET /monitoring/projects` — projects with active packages

<!-- api:generated GET /monitoring/projects -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `scope` | query | string | no, default `ongoing` | `ongoing` lists every project with active packages; `watched` only the caller's watch-list. |

<!-- /api:generated -->

`scope=ongoing` (default) lists every project with active packages; `scope=watched` only the caller's watch-list
(see [insights](insights.md)). A real answer, one project, shortened:

```json
{
  "projects": [
    {"projectId": "P181295", "name": "Community Access and Urban Services Enhancement Project II",
     "countryCode": "SB", "projectStatus": "Active", "closingDate": "2030-09-30T00:00:00",
     "packages": {"active": 48, "finished": 26, "replaced": 0, "stale": 3},
     "bidding": 4, "packagesWithWarnings": 11, "isr": null}
  ],
  "scope": "ongoing"
}
```

`bidding` is how many active packages are still open for bids; `packagesWithWarnings` how many have a forecast warning;
`isr` is the latest implementation status report rating when there is one. 30 projects at the time of writing.

## `GET /monitoring/map` — the same projects with their places

<!-- api:generated GET /monitoring/map -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `scope` | query | string | no, default `ongoing` | `ongoing` maps every project with active packages; `watched` only the caller's watch-list. |

<!-- /api:generated -->

For a map. Answer `{"points": [...], "unplaced": [...], "scope": "ongoing"}`; each point has `projectId`, `name`,
`countryCode`, `active`, `warnings` and `places`: a list of **at most one** place, the most precise the project has (`level` `place`, `region` or `country`; `place` is the
name, `lat`, `lon`, `source`, and `count`, how many places the point is the centre of). Sources and rules are in [the package map](packages.md#get-packagespackage_idmap--the-map-snapshot-of-a-package):
the World Bank IATI files first, the country's capital as the fallback. `unplaced` lists projects with no place at all (regional and multi-country projects).

## `GET /monitoring/projects/{project_id}` — one project with its packages

<!-- api:generated GET /monitoring/projects/{project_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | The project id, for example `P181295`. |

<!-- /api:generated -->

The project fields above plus `packageList`, every package with its status and forecast (77 for the example project;
the call can take several seconds). **404** `{"error": "no such project"}` when the project has no packages (a project with
no procurement is in [`/projects`](README.md#projects) instead).

## `GET /monitoring/package` — one package

<!-- api:generated GET /monitoring/package -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `id` | query | string | yes | The package id, for example `P181295/SB-HCC-458890-CS-CDS`. It contains slashes, so URL-encode it. |

<!-- /api:generated -->

Package ids contain slashes, so the id is a **query parameter**: `GET /monitoring/package?id=P181295/SB-HCC-458890-CS-CDS`
(URL-encode it). A real answer, shortened:

```json
{
  "packageId": "P181295/SB-HCC-458890-CS-CDS", "projectId": "P181295", "projectName": "Community Access and ...",
  "description": "Resident Works Supervisor [PIU-based, ...]", "procGroup": "CS", "methodCode": "CDS",
  "status": "active", "phase": "bidding", "reason": "no award yet, open 583 days (limit 683)", "ageDays": 583,
  "tenderStart": "2025-04-19", "awardDate": null, "lastNotice": "2025-04-19", "contractEnd": null,
  "warnings": ["slow"],
  "forecast": {
    "asOf": "2026-11-23",
    "stages": [{"stage": "...", "start": "...", "status": "...", "...": "see /monitoring/forecast"}],
    "warnings": [{"...": "..."}], "caveats": ["Tenders still open count as waiting (censored), ..."],
    "award": {"medianDays": 96, "p90Days": 588, "date": "2027-02-27", "p90Date": "2028-07-03",
              "within30": 0.0, "within90": 0.43, "basis": "31 comparable tenders still unawarded after 583 days ..."},
    "contractEnd": "2029-02-26"
  }
}
```

`forecast.award` is when the award is expected: `date` at the median, `p90Date` at the 90th percentile, and
`within30`/`within90` the chance it comes within 30 or 90 days from now. `warnings` is a list of short flags (`slow`);
**404** `{"error": "no such package"}` for an unknown id.

## `POST /monitoring/forecast` — forecast a package you describe

<!-- api:generated POST /monitoring/forecast -->

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `procGroup` | string | yes | GO goods, CW civil works, CS consulting services or NC non-consulting services |
| `methodCode` | string or null | no | Procurement method code, e.g. RFB; leave out to compare against the whole group |
| `tenderStart` | string (date) or null | no | When the tender opens or opened (YYYY-MM-DD) |
| `awardDate` | string (date) or null | no | The award date, if already awarded (YYYY-MM-DD) |
| `contractDurationDays` | integer or null | no | The contract's stated duration in days, if known |
| `reissued` | boolean | no | true if the package is a re-tender of an earlier one |
| `closingDate` | string (date) or null | no | The project's closing date (YYYY-MM-DD), if known |

<!-- /api:generated -->

For a package that is not in the data (a plan), **under way or already started**. `procGroup` is required; the dates are `YYYY-MM-DD`.

> **Not for a package that has not started.** With a `tenderStart` in the future the forecast treats the elapsed time as negative and answers meaningless numbers (verified: a start 98 days ahead
> answered "elapsedDays": -98 and a median of 215 days). For a package still being planned use [`POST /timeline-predictions`](timeline.md).

Real call:

```
curl -X POST https://<backend>/v1/monitoring/forecast -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"procGroup": "CW", "methodCode": "RFB", "tenderStart": "2026-09-01"}'
→ {"asOf": "2026-11-23",
   "stages": [{"stage": "bidding", "start": "2026-09-01", "status": "in progress", "elapsedDays": 83},
              {"stage": "contract", "start": "2027-04-08", "end": "2028-01-03", "status": "forecast", "durationDays": 270,
               "basis": "median of comparable contracts (CW via RFB, n=668)"}],
   "warnings": [], "caveats": ["Tenders still open count as waiting (censored), ..."],
   "award": {"medianDays": 136, "p90Days": 335, "date": "2027-04-08", "p90Date": "2027-10-24", "within30": 0.21,
             "within90": 0.41, "basis": "157 comparable tenders still unawarded after 83 days ... survival estimate"},
   "contractEnd": "2028-01-03"}
```

**400** `invalid request` when `procGroup` is missing (verified).

## `GET /freshness` — when each source was last read

<!-- api:generated GET /freshness -->

_No parameters and no request body._

<!-- /api:generated -->

Answer `{"sources": [...]}`; each has `entity`, a plain `label`, `lastRead` (UTC), `hoursAgo`, `everyHours` (how often it
is read) and `late` (true when overdue). Real example: procurement notices, last read 366.2 hours ago, every 1 hour,
`late: true`: a source that is not being refreshed shows here. 9 sources at the time of writing.

## Status rules — admin only

These three need the **admin** role (the planner token gets **403** `{"detail": "this needs the admin role"}`, verified).
Documented from the code; the example answers are from the code, not called.

### `GET /monitoring/status-rules`

<!-- api:generated GET /monitoring/status-rules -->

_No parameters and no request body._

<!-- /api:generated -->

Answer `{"rules": {...}, "defaults": {...}, "customised": ..., "counts": {...}}`: the active parameters, the built-in
defaults, whether they were changed, and how many packages each status has now. The parameters (`monitoring/status_rules.py`):
`stale_quantile` (default 0.99), `stale_max_days` (730), `contract_end_margin` (90 days), `estimate_contract_end` (true) and
`project_overrides` (`closed`, `closing_passed`, `completion_report`).

### `POST /monitoring/status-rules/dry-run`

<!-- api:generated POST /monitoring/status-rules/dry-run -->

**Request body** (`application/json`): see the example below

<!-- /api:generated -->

Send only the parameters to change (for example `{"stale_max_days": 365}`); it answers what the status counts would be,
without saving. **400** `{"error": "..."}` for an invalid change.

### `PUT /monitoring/status-rules`

<!-- api:generated PUT /monitoring/status-rules -->

**Request body** (`application/json`): see the example below

<!-- /api:generated -->

Saves the change (same body as the dry run) and answers like `GET`. **400** for an invalid change. Accepted from a signed-in
admin, or from a client address listed in `PROCINTEL_ADMIN_CLIENTS` (default this machine only); anyone else gets **403**
`{"error": "changing the status rules is only accepted from an administrative client (PROCINTEL_ADMIN_CLIENTS)"}` (from `api/access.py`).
