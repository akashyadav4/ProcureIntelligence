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
