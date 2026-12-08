# Packages (`/packages`)

One procurement package: its status and forecast, the documents with links, comparable packages and why they are comparable, and
its risks and lessons from past projects, and what to do about it before its plan is finalized. Role: **planner** (the bearer token works). Overview: [README](README.md).

A **package id contains a slash**, for example `P181295/SB-HCC-458890-CS-CDS`. Put it in the path as it is:
`GET /packages/P181295/SB-HCC-458890-CS-CDS`. (The older `GET /monitoring/package?id=...` still works; this is the same
package with more.)

## `GET /packages/{package_id}` — one package

<!-- api:generated GET /packages/{package_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `comparables` | query | integer | no, default `5` | How many comparable packages to return (0 to 20) |

<!-- /api:generated -->

`comparables` sets how many comparable packages to return (0 to 20, default 5). A real answer for
`GET /packages/P164764/ZM-MNDP-259759-CW-RFB?comparables=3`, shortened:

```json
{
  "packageId": "P164764/ZM-MNDP-259759-CW-RFB",
  "projectId": "P164764",
  "projectName": "Transforming Landscapes for Resilience and Development in Zambia",
  "projectUrl": "https://projects.worldbank.org/en/projects-operations/project-detail/P164764",
  "country": {"code": "ZM", "name": "Republic of Zambia", "region": "Eastern and Southern Africa"},
  "description": "Tender for Construction of Chifwenge- Chupa and Mwenge-Mukumbwa Embankments in Chilubi District, Northern Province",
  "procGroup": "CW", "methodCode": "RFB", "valueUsd": null,
  "status": "stale", "phase": null,
  "reason": "project ended (closing passed, completion report) without a recorded award",
  "ageDays": 1494, "tenderStart": "2022-10-21", "awardDate": null, "lastNotice": "2022-10-21",
  "contractEnd": null, "closingDate": "2025-12-31", "warnings": [], "forecast": null, "isr": null,
  "notices": [{"noticeId": "OP00...", "type": "...", "date": "2022-10-21", "version": 1, "awardDate": null}],
  "documents": [
    {"docId": "40113872", "type": "Implementation Completion and Results Report",
     "title": "Zambia - Transforming Landscapes for Resilience and Development Project", "date": "2026-06-26",
     "pdfUrl": "https://documents.worldbank.org/curated/en/099063026042020261/pdf/BOSIB-c951431c-....pdf",
     "textUrl": "https://documents.worldbank.org/curated/en/099063026042020261/text/BOSIB-c951431c-....txt"}
  ],
  "comparables": [
    {"packageId": "P164764/ZM-MNDP-462827-CW-RFB", "projectId": "P164764", "projectName": "Transforming Landscapes ...",
     "countryCode": "ZM", "method": "RFB", "description": "...", "tenderToAwardDays": 103, "valueUsd": null, "rebid": false,
     "reasons": ["same country", "same procurement method", "same kind of purchase", "similar description"],
     "reason": "Comparable: same country, same procurement method, same kind of purchase, similar description."}
  ]
}
```

- **Status, phase, forecast:** as in [`/monitoring/package`](monitoring.md): the status word (`active`, `finished`, `replaced`, `stale`), what
  decided it (`reason`), the dates, and for an **active** package the expected award in `forecast`. A stale or finished package has
  `forecast: null`.
- **`valueUsd`:** the package's price converted at the award year's rate; `null` when the notice gave no price (most do not).
- **Documents.** `documents` are the **project's reports** we hold, newest first, each with `pdfUrl` and `textUrl` (null when we hold none).
  `notices` are the package's own procurement notices; a notice has **no page or link of its own**, so use `projectUrl`, whose
  procurement tab lists them.
- **Comparables.** Closest first, never the package itself. They come from a search over package descriptions (hence "similar
  description" among the reasons); when that search is not available the list falls back to packages of the same group and method,
  those from the same country first, and "similar description" is then not claimed. Each `reasons` entry is a fact both packages share:
  `same country`, `same procurement method`, `same kind of purchase` (always true: the search stays within the group), `similar
  value` (within a factor of 2, when both values are known), `similar description`. `tenderToAwardDays` is how long that package's
  award took, null when it was never awarded or not known.

Errors: **404** `{"error": "no such package"}` (verified, also for a malformed id).

## `GET /packages/{package_id}/risks-and-lessons` — risks and lessons from past projects

<!-- api:generated GET /packages/{package_id}/risks-and-lessons -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

The package is assessed as if it were being planned (the same assessment as [`POST /assess`](assess.md), using its country, group, method, value and
description), and the answer gives its risks, each with the records it rests on, and lessons from past reports, each with the passage
and why it matched. A language model picks the lessons, so allow several seconds (about 2 s in the call below; up to about 15 s
at other times). A real answer for the package above, shortened:

```json
{
  "packageId": "P164764/ZM-MNDP-259759-CW-RFB",
  "risks": [
    {"id": "long-cycle", "label": "Award takes longer than 6 months", "level": "high", "stage": "bidding", "basis": "statistic",
     "detail": "35% of 217 comparable packages took more than 180 days from tender notice to award ...",
     "sources": [{"kind": "package", "ref": "P160739/MV-MEE-158461-CW-RFB",
                  "label": "Upgrading of Fuel Distribution Network ...",
                  "detail": "990 days from tender to award · MV · P160739 · awarded 2023", "url": "https://projects.worldbank.org/..."}],
     "cited": true},
    {"id": "model-timeline", "label": "Predicted award time: about 124 days", "level": "medium", "stage": "bidding", "basis": "model",
     "detail": "...", "sources": [], "cited": false}
  ],
  "lessons": [
    {"text": "Procurement performance was generally satisfactory, with systems and processes in place to ...",
     "citation": {"id": "40113872:70", "docId": "40113872", "docType": "Implementation Completion and Results Report",
                  "title": "Zambia - Transforming Landscapes ...", "section": "...", "quote": "...",
                  "url": "https://documents.worldbank.org/...", "projectId": "P164764", "projectName": "...", "countryCode": "ZM"},
     "relevance": 1.0,
     "why": ["same country", "Civil Works terms", "same sector family: Water, Sanitation and Waste Management"],
     "stage": null}
  ],
  "caveats": ["Timeline and risk numbers are statistics over historical World Bank procurement ...", "..."]
}
```

- **`sources`** are what a risk rests on: past packages, reports or indicators, each with a label, the detail and a link. **`cited: false`**
  means no record is attached (for example a risk from the prediction model): show it as unsupported, not as evidence.
- **`lessons`** are passages from past reports. `text` is the passage as written; `citation` says where it comes from (report, section,
  link); `relevance` is 0 to 1; `why` lists what it matched this package on. The citation `id` can be opened in full with
  [`GET /passages/{id}`](ask.md).
- **`caveats`** are plain sentences to show with the answer.

Errors: **404** `{"error": "no such package"}` (verified); **409** `{"error": "the package has no country or no procurement method, so it cannot be
assessed"}` (from the code: a package whose project has no country, or with no method).

## `GET /packages/{package_id}/actions` — what to do before the plan is finalized

<!-- api:generated GET /packages/{package_id}/actions -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

Helps a procurement specialist review one package before the procurement plan is finalized. PRISM reads the package's row in the project's
**latest public procurement plan** (taken from the World Bank's documents list, see [`GET /projects/{id}/documents`](README.md#projects)),
checks the lessons from past reports against that row, and suggests an action for each lesson that applies. A language model reads the plan and judges the
lessons, so allow tens of seconds (about 30 to 40 s in the calls tried). The result is an aid: the specialist decides.

1. **Core fields.** `activity_reference`, `description`, `category`, `procurement_method`, `review_type`, `estimated_amount`,
   `planned_notice_or_invitation_date` and `planned_signing_date` are copied out of the plan row together with the words they came from; a value whose
   words are not in the plan is dropped. An applicable field with no value is in `missing_fields`. The notice date is not applicable to a direct or single-source
   method. If the plan row cannot be read at all, the fields are listed in `unavailable_fields` with the reason. The category is often a heading above the row
   rather than a column, so it can show as missing.
2. **Lessons.** The lessons are those of [`/risks-and-lessons`](#get-packagespackage_idrisks-and-lessons--risks-and-lessons-from-past-projects) (up to 5). Each becomes a
   finding with `applicability` `applies`, `does_not_apply` or `insufficient_evidence`. `applies` always has words found in the plan behind it; without them it is
   downgraded to `insufficient_evidence`. When a lesson cannot be judged (for example the model failed) it says so in `reason` and the other lessons still run.
3. **Actions.** One action for each finding that applies, with `finding_id` pointing at it.
4. **Sources.** `sources` holds the plan row (`plan`), the plan passages quoted (`plan-<n>-<m>`) and the past report passages (`past-<n>`). A plan passage
   links to the plan PDF (with `#page=` when the page is known); a past passage links to its report.

A real answer for a works package of project P176429, shortened to the one finding that applies (the other four were `insufficient_evidence`):

```json
{
  "package_id": "P176429/CWSIP/W1- LOT 1 AND LOT 2",
  "project_id": "P176429",
  "missing_fields": [
    {
      "field": "category",
      "reason": "The plan row for this package shows no value for it.",
      "source_ids": [
        "plan"
      ]
    },
    {
      "field": "planned_notice_or_invitation_date",
      "reason": "The plan row for this package shows no value for it.",
      "source_ids": [
        "plan"
      ]
    },
    {
      "field": "planned_signing_date",
      "reason": "The plan row for this package shows no value for it.",
      "source_ids": [
        "plan"
      ]
    }
  ],
  "unavailable_fields": [],
  "findings": [
    {
      "id": "F5",
      "risk": "Packaging large design-supply-install (turnkey) work into big contracts can leave few suppliers able to bid, and delays in contractor mobilization and material delivery then follow.",
      "lesson": "The compensation backlog reflects both the complexity of land acquisition in a densely populated country and limited capacity to manage resettlement obligations at this scale. Factors subject to imple",
      "similarity": "Like the transmission project, this package is a large design, supply and installation contract (a Design and Build works contract) opened to international bidders.",
      "applicability": "applies",
      "reason": "The plan puts two water supply systems (Lot-1 Mohara, Lot-2 Modunaghat and Kalurghat) under one reference, CWSIP/W1- LOT 1 AND LOT 2, at an estimated USD 176,868,566, using a Design and Build SPD. This is large turnkey-type packaging. The plan does not show how many qualified bidders there are, so the market risk is possible but not confirmed.",
      "past_source_ids": [
        "past-5"
      ],
      "package_source_ids": [
        "plan",
        "plan-5-1",
        "plan-5-2"
      ]
    }
  ],
  "actions": [
    {
      "finding_id": "F5",
      "title": "Test market depth for combined lots",
      "instruction": "Before the request for proposals is issued, check how many qualified international firms can take on a design-and-build contract of this size, and whether Lot-1 and Lot-2 can be bid or awarded separately to widen competition. Also ask bidders for their material delivery and mobilization plans to allow for supply chain delays."
    }
  ],
  "sources": [
    {
      "id": "plan",
      "url": "https://documents.worldbank.org/curated/en/099092226030015404/pdf/P176429-b20cea33-678e-4de3-b04a-f9e58e44070d.pdf",
      "location": "Procurement plan of 2026-09-22, row for CWSIP/W1- LOT 1 AND LOT 2 (found by reference)",
      "evidence": "description: Construction, Design, Suppl y, Installation, Testing & Com missioning for System Impro vement and DMA Formation of; reference: CWSIP/W1- LOT 1 AND "
    },
    {
      "id": "past-5",
      "url": "https://documents.worldbank.org/curated/en/099063026095538943/pdf/BOSIB-f2e9e825-340f-4183-bd30-7da65cad6b44.pdf",
      "location": "Bangladesh - Enhancement and Strengthening of Power Transmission Network in Eastern Region Project : Additional Financing\n, B. Key Factors During Implementation",
      "evidence": "The compensation backlog reflects both the complexity of land acquisition in a densely populated country and limited capacity to manage resettlement obligations"
    },
    {
      "id": "plan-5-1",
      "url": "https://documents.worldbank.org/curated/en/099092226030015404/pdf/P176429-b20cea33-678e-4de3-b04a-f9e58e44070d.pdf",
      "location": "Procurement plan of 2026-09-22",
      "evidence": "Request for Propo sal Design and Bu ild - Works SPD (S ingle-stage)"
    },
    {
      "id": "plan-5-2",
      "url": "https://documents.worldbank.org/curated/en/099092226030015404/pdf/P176429-b20cea33-678e-4de3-b04a-f9e58e44070d.pdf",
      "location": "Procurement plan of 2026-09-22",
      "evidence": "CWSIP/W1- LOT 1 AND LOT 2"
    }
  ]
}
```

Status codes: **200** with empty lists when a check finds nothing (from the tests; the two packages called live had entries in the lists). **404** `{"error": "no such package"}`. **422** `{"error": "..."}` when the project has no public procurement
plan PRISM can read, or the latest plan has no row for the package (from the code, not called). **503** when no language model is configured (from the code, not
called). The package id contains a slash: put it in the path as it is, spaces as `%20`.

## `GET /packages/{package_id}/map` — the map snapshot of a package

<!-- api:generated GET /packages/{package_id}/map -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id; it contains a slash |
| `asOf` | query | string or null | no | Date YYYY-MM-DD, today or earlier; omit for the latest state |
| `includeSatellite` | query | boolean | no, default `False` | True when the satellite layer is on |

<!-- /api:generated -->

**Who:** planner (the bearer token works). **Errors:** 400 bad or future `asOf`; 404 no such package; 503 the package store cannot answer.

One snapshot for the package map: `packageId`, `projectId`, `asOf`, `mode` (`latest` or `as_of`), `snapshotStatus` (`available`, `partial`,
`unavailable`), `stage` (`code`, `effectiveOn`, `sourceIds`), `timeline` (`startDate`, `endDate`), `sites` (GeoJSON FeatureCollection, longitude then
latitude), `activities`, `layers` (`baseMap`, `satellite`) and `sources`. The full contract is the team's "Package map API" note; the shapes follow it.

**What is real and what is sample today** (VERIFIED from the code, `procintel/packages/site_map.py`):
- `stage` and `timeline` are real, derived from the package's tender, award and contract-end dates as of the chosen day.
- The project data holds no site coordinates. A package listed in `sample_sites.json` (SAMPLE data, e.g. `P181295/SB-HCC-458890-CS-CDS`) gets sample sites,
  activities, sources and a sample satellite scene. Any other package gets one point at its country's capital (`precision: "country"`, from the World Bank
  country API), no activities, and `snapshotStatus: "available"`; a package with no place at all gets `partial` and empty lists.
- Tiles: the browser fetches them from a public tile service (only tile numbers go out, none of our data). Defaults: OpenStreetMap streets and Esri World Imagery
  satellite. Change them in `.env`: `PROCINTEL_MAP_STREET_URL`, `_ATTRIBUTION`, `_MAXZOOM` and `PROCINTEL_MAP_SATELLITE_URL` (may contain `{captured}`), `_ATTRIBUTION`,
  `_MAXZOOM`. The Esri tiles are one current mosaic, not a dated scene: `capturedOn` and `coverage` come from the sample data, not from the imagery.

### Example answers (called on a running backend with test data, 2026-12-08; long coordinate lists shortened to `[...]`)

**A package with no sample sites** (`GET /packages/P163035/KE-CORE-436863-GO-RFQ/map?includeSatellite=true`). The location is the country's capital, not the package's
site, so `precision` is `country`. There is no activity and no satellite scene over a single point:

```json
{
 "packageId": "P163035/KE-CORE-436863-GO-RFQ",
 "projectId": "P163035",
 "asOf": "2026-12-08",
 "mode": "latest",
 "snapshotStatus": "available",
 "stage": {
  "code": "completed",
  "effectiveOn": "2025-07-14",
  "sourceIds": [
   "package-record"
  ]
 },
 "timeline": {
  "startDate": "2024-08-18",
  "endDate": "2026-12-08"
 },
 "sites": {
  "type": "FeatureCollection",
  "features": [
   {
    "type": "Feature",
    "id": "country-1",
    "geometry": {
     "type": "Point",
     "coordinates": [
      36.8126,
      -1.27975
     ]
    },
    "properties": {
     "name": "Nairobi, Kenya",
     "kind": "site",
     "precision": "country",
     "sourceIds": [
      "place-1"
     ]
    }
   }
  ]
 },
 "activities": [],
 "layers": {
  "baseMap": {
   "id": "street",
   "tileUrlTemplate": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
   "attribution": "\u00a9 OpenStreetMap contributors",
   "maxZoom": 19
  },
  "satellite": {
   "status": "unavailable",
   "layer": null,
   "reason": "no_usable_scene"
  }
 },
 "sources": [
  {
   "id": "package-record",
   "label": "World Bank procurement record of the package",
   "url": null,
   "recordedAt": null
  },
  {
   "id": "place-1",
   "label": "World Bank country API: capital city",
   "url": null,
   "recordedAt": null
  }
 ]
}
```

**The sample package, latest state** (`GET /packages/P181295/SB-HCC-458890-CS-CDS/map?includeSatellite=true`). The stage comes from the package's real dates; every
site, activity, progress figure and the satellite scene is SAMPLE data (the sources are labelled "Sample:"):

```json
{
 "packageId": "P181295/SB-HCC-458890-CS-CDS",
 "projectId": "P181295",
 "asOf": "2026-12-08",
 "mode": "latest",
 "snapshotStatus": "available",
 "stage": {
  "code": "bidding",
  "effectiveOn": "2025-04-18",
  "sourceIds": [
   "package-record"
  ]
 },
 "timeline": {
  "startDate": "2025-04-18",
  "endDate": "2026-12-08"
 },
 "sites": {
  "type": "FeatureCollection",
  "features": [
   {
    "type": "Feature",
    "id": "site-1",
    "properties": {
     "name": "East School",
     "kind": "site",
     "precision": "mapped",
     "sourceIds": [
      "plan-v1"
     ]
    },
    "geometry": {
     "type": "Polygon",
     "coordinates": "[...]"
    }
   },
   {
    "type": "Feature",
    "id": "route-1",
    "properties": {
     "name": "Access road",
     "kind": "route",
     "precision": "mapped",
     "sourceIds": [
      "plan-v1"
     ]
    },
    "geometry": {
     "type": "LineString",
     "coordinates": "[...]"
    }
   }
  ]
 },
 "activities": [
  {
   "id": "activity-1",
   "name": "Build classroom extension",
   "siteIds": [
    "site-1"
   ],
   "geometry": {
    "type": "Polygon",
    "coordinates": "[...]"
   },
   "status": "in_progress",
   "statusOn": "2026-07-28",
   "plannedStartOn": "2026-07-15",
   "plannedEndOn": "2026-09-15",
   "actualStartOn": "2026-07-28",
   "actualEndOn": null,
   "progress": {
    "completed": 40,
    "total": 100,
    "unit": "percent",
    "reportedOn": "2026-10-02",
    "sourceIds": [
     "progress-1"
    ]
   },
   "sourceIds": [
    "plan-v1"
   ]
  },
  {
   "id": "activity-2",
   "name": "Upgrade access road",
   "siteIds": [
    "route-1"
   ],
   "geometry": null,
   "status": "planned",
   "statusOn": "2026-11-01",
   "plannedStartOn": "2026-11-01",
   "plannedEndOn": "2027-01-31",
   "actualStartOn": null,
   "actualEndOn": null,
   "progress": null,
   "sourceIds": [
    "plan-v1"
   ]
  }
 ],
 "layers": {
  "baseMap": {
   "id": "street",
   "tileUrlTemplate": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
   "attribution": "\u00a9 OpenStreetMap contributors",
   "maxZoom": 19
  },
  "satellite": {
   "status": "available",
   "reason": null,
   "layer": {
    "id": "scene-2026-06-24",
    "tileUrlTemplate": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    "attribution": "Imagery \u00a9 Esri, Maxar, Earthstar Geographics",
    "maxZoom": 19,
    "capturedOn": "2026-06-24",
    "coverage": {
     "type": "Polygon",
     "coordinates": "[...]"
    }
   }
  }
 },
 "sources": [
  {
   "id": "package-record",
   "label": "World Bank procurement record of the package",
   "url": null,
   "recordedAt": null
  },
  {
   "id": "plan-v1",
   "label": "Sample: approved school extension plan",
   "url": null,
   "recordedAt": "2026-06-10T10:30:00Z"
  },
  {
   "id": "progress-1",
   "label": "Sample: site progress report",
   "url": null,
   "recordedAt": "2026-10-02T09:00:00Z"
  }
 ]
}
```

With `asOf=2026-06-30` the same package shows both activities as `planned`, no progress, and only the `plan-v1` source; with `asOf=2026-06-01` (before that plan was
recorded) it returns `snapshotStatus: "partial"` with no sites. A date before the package has any record returns `unavailable`, stage `unknown`.

### Sample data in this endpoint (replace before relying on it)

| Part of the answer | Where it comes from today |
| --- | --- |
| `stage`, `timeline` | real: the package's tender, award and contract-end dates |
| Capital-city point for packages without sample sites | real country data (World Bank country API), but a country-level pin, not the package's site |
| Sites, routes, activities, progress, their dates, `plan-v1` and `progress-1` sources | SAMPLE: `procintel/packages/sample_sites.json`, only for `P181295/SB-HCC-458890-CS-CDS` |
| Satellite `capturedOn` and `coverage` | SAMPLE (same file); the imagery itself is Esri's current mosaic, not that dated scene |
| Street tiles | OpenStreetMap (public service; only tile numbers leave the machine) |
| `cancelled` stage, source permissions | not built: no cancellation record and no per-source permissions exist yet |


## `GET /packages/{package_id}/timeline` — stages with planned, actual and predicted days

<!-- api:generated GET /packages/{package_id}/timeline -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `planned` | query | boolean | no, default `True` | Read the procurement plan for the planned days (slower); false leaves them null |

<!-- /api:generated -->

The stages of one package, each with **planned days** (what the procurement plan allows), **actual days** (when the stage is over) and **predicted days**
(when it is not). Every package of a project at once: [`GET /projects/{id}/package-timelines`](#get-projectsproject_idpackage-timelines--the-same-for-every-package-of-a-project).

| Stage (`key`) | From to | Planned days | Actual days | Predicted days |
|---|---|---|---|---|
| `preparation_to_tender` | draft documents (or terms of reference) to the tender notice | the plan | the plan's Actual dates | none |
| `tender_to_award` | tender notice to award | the plan, up to the evaluation report and recommendation for award (the plan has no award date) | the notices | the package forecast (`/packages/{id}` → `forecast`) |
| `award_to_signing` | award to contract signing | the plan: evaluation report to signing | the contracts, matched by reference | typical for comparable packages |
| `tender_to_signing` | tender notice to contract signing | the plan, as one span | notices and contracts, else the plan | the two above added |
| `signing_to_completion` | contract signing to contract completion | the plan | the plan's actual completion date, when it shows one | the contract's stated duration, else typical for comparable contracts |

- **`status`** of a stage is `completed`, `in_progress` or `pending`. A completed stage has `actualDays`; the others have `predictedDays`.
- **When the contract has ended** (`contractEnded`: its end date has passed, or the plan shows an actual completion date) there are **no predictions**, only planned
  and actual days. A package that is `stale` or `replaced` has none either: no forecast is made for it (`caveats` says so).
- **`milestones`** lists the package's milestones: draft documents (or terms of reference), notice, documents issued, opening, evaluation report and
  recommendation for award, signed contract, contract completion. Each has `plannedDate`, `actualDate` and `predictedDate`, and the same three as
  **absolute days from the tender notice** (`plannedDays`, `actualDays`, `predictedDays`; the notice is day 0, a milestone before it is negative).
  `predictedDays` is the day the milestone is predicted to fall on, not a duration. It exists only for a milestone that is not done: evaluation (the
  award forecast stands for it), signing (award plus the typical signing time) and completion (signing plus the contract's duration). The other milestones
  have no forecast model, so their `predictedDays` is null, and so is every milestone of a finished, stale or replaced package. The day 0 for planned days
  is the planned notice, for actual days the actual notice, for predicted days the actual notice (else the planned one).
- **Where the dates come from:** the table of the project's latest public procurement plan, read by column position, so a blank cell stays blank (about 3 s for
  a plan, then kept for an hour). If the table cannot be read, a model reads the planned notice, signing and completion dates from the plan's text and there are no
  actual dates from the plan (`plan.locatedBy` says which). `planned=false` skips the plan: planned days are null, the call is fast.
- **Null days** always come with a reason in `note` or `caveats`: the plan has no award date; a finished contract whose plan row has no actual completion date shows
  planned days only; no plan or no row for the package.
- Two limits to know: the plan's Actual columns are filled by the project team, so an Actual may be missing or late; and predictions of a few days for
  `award_to_signing` come from how quickly comparable contracts were signed in our data.

A real answer for a works package of project P176429 (the plan table was read; the stages ahead show planned against predicted days):

```json
{
  "packageId": "P176429/CWSIP/W1- LOT 1 AND LOT 2",
  "projectId": "P176429",
  "asOf": "2026-11-25",
  "status": "active",
  "contractEnded": false,
  "plan": {
    "docId": "40128614",
    "date": "2026-09-22",
    "url": "https://documents.worldbank.org/curated/en/09909222603001540...",
    "locatedBy": "plan table"
  },
  "stages": [
    {
      "key": "preparation_to_tender",
      "label": "Draft documents to tender notice",
      "status": "completed",
      "plannedDays": 10,
      "actualDays": 111,
      "predictedDays": null,
      "start": "2026-06-30",
      "end": "2026-10-19",
      "note": null
    },
    {
      "key": "tender_to_award",
      "label": "Tender notice to award",
      "status": "in_progress",
      "plannedDays": 135,
      "actualDays": null,
      "predictedDays": 127,
      "start": "2026-10-19",
      "end": "2027-02-23",
      "note": "The plan dates the stage up to the evaluation report and recommendation for award; it has no award date."
    },
    {
      "key": "award_to_signing",
      "label": "Award to contract signing",
      "status": "pending",
      "plannedDays": 42,
      "actualDays": null,
      "predictedDays": 7,
      "start": null,
      "end": null,
      "note": null
    },
    {
      "key": "tender_to_signing",
      "label": "Tender notice to contract signing",
      "status": "in_progress",
      "plannedDays": 177,
      "actualDays": null,
      "predictedDays": 134,
      "start": "2026-10-19",
      "end": "2026-04-06",
      "note": null
    },
    {
      "key": "signing_to_completion",
      "label": "Contract signing to completion",
      "status": "pending",
      "plannedDays": 1275,
      "actualDays": null,
      "predictedDays": 180,
      "start": null,
      "end": "2029-10-02",
      "note": "Predicted days are the contract's stated duration when known, else the typical duration of comparable contracts."
    }
  ],
  "milestones": [
    {
      "key": "draft_documents",
      "label": "Draft bidding documents or terms of reference",
      "plannedDate": "2025-10-01",
      "actualDate": "2026-06-30",
      "predictedDate": null,
      "plannedDays": -10,
      "actualDays": -111,
      "predictedDays": null
    },
    {
      "key": "notice",
      "label": "Tender notice or invitation",
      "plannedDate": "2025-10-11",
      "actualDate": "2026-10-19",
      "predictedDate": null,
      "plannedDays": 0,
      "actualDays": 0,
      "predictedDays": null
    },
    {
      "key": "opening",
      "label": "Bid or proposal opening",
      "plannedDate": "2025-10-12",
      "actualDate": null,
      "predictedDate": null,
      "plannedDays": 1,
      "actualDays": null,
      "predictedDays": null
    },
    {
      "key": "evaluation",
      "label": "Evaluation report and recommendation for award",
      "plannedDate": "2026-02-23",
      "actualDate": null,
      "predictedDate": "2027-02-23",
      "plannedDays": 135,
      "actualDays": null,
      "predictedDays": 127
    },
    {
      "key": "signing",
      "label": "Contract signed",
      "plannedDate": "2026-04-06",
      "actualDate": null,
      "predictedDate": "2027-03-02",
      "plannedDays": 177,
      "actualDays": null,
      "predictedDays": 134
    },
    {
      "key": "completion",
      "label": "Contract completion",
      "plannedDate": "2029-10-02",
      "actualDate": null,
      "predictedDate": "2027-08-29",
      "plannedDays": 1452,
      "actualDays": null,
      "predictedDays": 314
    }
  ],
  "caveats": []
}
```

Errors: **404** `{"error": "no such package"}` (verified). A missing plan, a plan without a row for the package or no language model does not fail the call: the planned days
are null and `caveats` says why.

## `GET /projects/{project_id}/package-timelines` — the same for every package of a project

<!-- api:generated GET /projects/{project_id}/package-timelines -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | World Bank project id, e.g. P176429 |
| `planned` | query | boolean | no, default `True` | Read the procurement plan for the planned days (slower); false leaves them null |

<!-- /api:generated -->

The `GET /packages/{id}/timeline` answer for each package of the project that has procurement, active first and finished last: `{"projectId", "count", "packages": [...]}`.
The plan is read once for the project. For project P176429 (13 packages: 7 active, 5 stale, 1 finished) it answered in about 1.5 s once the plan was read.
Errors: **404** `{"error": "no such project or it has no procurement packages"}` (from the code, not called).
