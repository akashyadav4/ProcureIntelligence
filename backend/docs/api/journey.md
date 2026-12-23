# Procurement Specialist journey (`/journey`)

The eight steps of the specialist journey for one package: support the PPSD, review it, clear the Procurement Plan, review bidding documents,
review the evaluation, award and standstill, sign the planning brief, learn from the outcome. Role: **planner** (the bearer token works).
Overview: [README](README.md). Design: `docs/proposal/specialist-journey-design.md`.

- Every finding names its rule, the rule-pack version, and the document, edition and paragraph the rule comes from.
- A check that lacks an input returns `not_checkable` and says which input. Nothing is guessed.
- PRISM recommends and verifies. A signature is a record of confirmation, not an approval.
- Package ids contain a slash (`P181295/SB-HCC-458890-CS-CDS`): put them in the path as they are.

## `GET /journey/rule-pack` — the rules and what is not checked yet

<!-- api:generated GET /journey/rule-pack -->

_No parameters and no request body._

<!-- /api:generated -->

## `PUT /journey/projects/{project_id}/ppsd` — save a version of the PPSD record

<!-- api:generated PUT /journey/projects/{project_id}/ppsd -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | The World Bank project id, for example P181237 |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `form` | one of `short`, `long` | yes |  |
| `documentDate` | string or null | no |  |
| `overallRiskRating` | object (SourcedRisk) or null | no |  |
| `earlyMarketEngagement` | object (SourcedEmm) or null | no |  |
| `ratedCriteriaDescribed` | object (SourcedBool) or null | no |  |
| `localLabourAssessment` | object (SourcedLabour) or null | no |  |
| `coversMonths` | integer or null | no |  |
| `sourceDocumentId` | string or null | no |  |
| `contracts` | array of object (Contract) | no |  |

<!-- /api:generated -->

Every call makes a new version. Each value you give carries `sourceText`, the words in the PPSD it came from; without them the call is refused (400).
Contracts are the rows of the PPSD's summary table.

## `GET /journey/projects/{project_id}/ppsd` — the current record

<!-- api:generated GET /journey/projects/{project_id}/ppsd -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | The World Bank project id, for example P181237 |

<!-- /api:generated -->

## `GET /journey/projects/{project_id}/ppsd/history` — every version

<!-- api:generated GET /journey/projects/{project_id}/ppsd/history -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | The World Bank project id, for example P181237 |

<!-- /api:generated -->

## `POST /journey/projects/{project_id}/ppsd-checks` — check the PPSD record

<!-- api:generated POST /journey/projects/{project_id}/ppsd-checks -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | The World Bank project id, for example P181237 |

<!-- /api:generated -->

## `PATCH /journey/findings/{finding_id}` — accept, edit or reject a finding

<!-- api:generated PATCH /journey/findings/{finding_id} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `finding_id` | path | string | yes | The finding id, as the checks return it |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `decision` | string | yes |  |
| `reason` | string | no |  |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/state` — the eight steps of a package

<!-- api:generated GET /journey/packages/{package_id}/state -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `reviewType` | query | string or null | no | prior or post, from the plan row |
| `method` | query | string or null | no | The procurement method, for example RFB or RFQ |

<!-- /api:generated -->

## `PUT /journey/packages/{package_id}/state/{step}` — set a step's status

<!-- api:generated PUT /journey/packages/{package_id}/state/{step} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `step` | path | integer | yes | The step number, 1 to 8 |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `status` | string | yes |  |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/plan-links` — plan rows linked to PPSD contracts

<!-- api:generated GET /journey/packages/{package_id}/plan-links -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

## `PUT /journey/packages/{package_id}/plan-links` — confirm or clear a link

<!-- api:generated PUT /journey/packages/{package_id}/plan-links -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `planRowId` | string | yes |  |
| `ppsdContractId` | string or null | no |  |

<!-- /api:generated -->

## `POST /journey/packages/{package_id}/plan-checks` — check a plan row

<!-- api:generated POST /journey/packages/{package_id}/plan-checks -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `planRow` | object (PlanRow) | yes |  |

<!-- /api:generated -->

## `PUT /journey/packages/{package_id}/award` — save the award record and get the deadlines

<!-- api:generated PUT /journey/packages/{package_id}/award -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `notificationDate` | string | yes |  |
| `awardNotifiedDate` | string or null | no |  |
| `contractAwardDate` | string or null | no |  |
| `canPublishedDate` | string or null | no |  |
| `debriefRequested` | string or null | no |  |
| `delayedDebriefs` | array of string | no |  |
| `noStandstillReason` | string or null | no |  |
| `holidays` | array of string | no |  |
| `weekend` | one of `sat-sun`, `fri-sat`, `thu-fri`, `fri`, `sat` or null | no |  |
| `complaints` | array of object (Complaint) | no |  |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/award` — the saved record and deadlines

<!-- api:generated GET /journey/packages/{package_id}/award -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

## `POST /journey/packages/{package_id}/bidding-reading` — read a bidding document file

<!-- api:generated POST /journey/packages/{package_id}/bidding-reading -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`multipart/form-data`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `file` | string | yes | The bidding document: PDF, Word or text, up to 50 MB |

<!-- /api:generated -->

## `POST /journey/packages/{package_id}/bidding-checks` — check the bidding document facts

<!-- api:generated POST /journey/packages/{package_id}/bidding-checks -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `competition` | string or null | no |  |
| `noticeDate` | string or null | no |  |
| `submissionDate` | string or null | no |  |
| `method` | string or null | no |  |
| `planMethod` | string or null | no |  |
| `ratedCriteria` | boolean or null | no |  |
| `ratedCriteriaWeightPercent` | number or null | no |  |
| `envelopes` | string or null | no |  |
| `agreedShorterWithBank` | boolean | no |  |
| `holidays` | array of string | no |  |
| `weekend` | one of `sat-sun`, `fri-sat`, `thu-fri`, `fri`, `sat` or null | no |  |
| `reference` | string or null | no |  |
| `deadlines` | object (Deadlines) or null | no |  |
| `blanks` | array of object (Blank) or null | no |  |
| `clauses` | object (ClauseSummary) or null | no |  |

<!-- /api:generated -->

## `PUT /journey/packages/{package_id}/evaluation` — save the evaluation report facts

<!-- api:generated PUT /journey/packages/{package_id}/evaluation -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `bidsReceived` | integer or null | no |  |
| `evaluationReportDate` | string or null | no |  |
| `noaDate` | string or null | no |  |
| `awardDate` | string or null | no |  |
| `recommendedAmountUsd` | number or null | no |  |
| `recommendedAmount` | number or null | no |  |
| `recommendedCurrency` | string or null | no |  |
| `submissionDate` | string or null | no |  |
| `openingDate` | string or null | no |  |
| `technicalResultsDate` | string or null | no |  |
| `financialOpeningDate` | string or null | no |  |
| `bidValidUntil` | string or null | no |  |
| `method` | string or null | no |  |
| `reference` | string or null | no |  |
| `holidays` | array of string | no |  |
| `weekend` | one of `sat-sun`, `fri-sat`, `thu-fri`, `fri`, `sat` or null | no |  |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/evaluation` — the saved facts

<!-- api:generated GET /journey/packages/{package_id}/evaluation -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/rules` — look up the rules that apply

<!-- api:generated GET /journey/packages/{package_id}/rules -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `reviewType` | query | one of `prior`, `post` or null | no | The review route, when the plan row does not say |
| `method` | query | string or null | no | The procurement method, when no step says |

<!-- /api:generated -->

## `POST /journey/packages/{package_id}/evaluation-reading` — read an evaluation report file

<!-- api:generated POST /journey/packages/{package_id}/evaluation-reading -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`multipart/form-data`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `file` | string | yes | The evaluation report: PDF, Word or text, up to 50 MB |

<!-- /api:generated -->

## `POST /journey/packages/{package_id}/evaluation-checks` — check the facts

<!-- api:generated POST /journey/packages/{package_id}/evaluation-checks -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

## The planning brief

A brief is assembled from the findings the specialist accepted or edited, each line with its source. Signing locks a version; the signature is a record of confirmation,
**not an approval**.

With `{"writeNarrative": true}` the draft also gets a narrative: what is bought, what the checks found, every confirmed finding that needs attention (latest step first), how
comparable packages ran, quotes from past reports and the recorded outcomes of similar packages. Each sentence is stated from the records as it stands, with its `sources`; no
language model writes any of it.
A signed version says in `changedSince` when the findings, decisions or PPSD record have changed since it was signed.
`{"keepNarrative": [0, 2]}` keeps only those sentences of the current draft. A narrative written before the checks changed blocks signing until a new draft is made.

### `POST /journey/packages/{package_id}/brief` — draft the brief

<!-- api:generated POST /journey/packages/{package_id}/brief -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`): see the example below

<!-- /api:generated -->

### `GET /journey/packages/{package_id}/brief` — read the brief

<!-- api:generated GET /journey/packages/{package_id}/brief -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `version` | query | integer or null | no | A version number; the latest when omitted |

<!-- /api:generated -->

### `POST /journey/packages/{package_id}/brief/sign` — sign and lock

<!-- api:generated POST /journey/packages/{package_id}/brief/sign -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `version` | integer | yes |  |
| `name` | string | yes |  |
| `timeZone` | string or null | no | The signer's time zone, such as Africa/Nairobi, used to date the signature; without it the date is UTC |

<!-- /api:generated -->

### `GET /journey/packages/{package_id}/brief/export` — download as Word

<!-- api:generated GET /journey/packages/{package_id}/brief/export -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `version` | query | integer or null | no | A version number; the latest when omitted |

<!-- /api:generated -->

## `PUT /journey/packages/{package_id}/outcome` — save the outcome

<!-- api:generated PUT /journey/packages/{package_id}/outcome -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

**Request body** (`application/json`): see the example below

<!-- /api:generated -->

The answer compares the time from "Tender notice" to "Contract award" with the plan and the benchmark (`timing`) and files the case under its PPSD contract, plan row, signed brief,
kind of purchase, method and country (`labels`). The evidence pack of a package that buys the same kind of thing then shows it under `cases`.

## `GET /journey/packages/{package_id}/outcome/suggestion` — dates to start from

<!-- api:generated GET /journey/packages/{package_id}/outcome/suggestion -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/outcome` — the saved outcome

<!-- api:generated GET /journey/packages/{package_id}/outcome -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

## `POST /journey/feedback` — rate a finding or a brief

<!-- api:generated POST /journey/feedback -->

**Request body** (`application/json`): see the example below

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/evidence-pack` — the evidence pack (step 1)

<!-- api:generated GET /journey/packages/{package_id}/evidence-pack -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `lessons` | query | boolean | no, default `True` | false: answer without the lessons, which wait on a language model |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/evidence-pack/export` — download as Word

<!-- api:generated GET /journey/packages/{package_id}/evidence-pack/export -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

## `GET /journey/findings` — the stored findings of a project or package

<!-- api:generated GET /journey/findings -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `scope` | query | string | yes | project or package |
| `id` | query | string | yes | The project id or the package id |
| `step` | query | integer or null | no | Only this step, 1 to 8 |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/entries/{step}` — what was entered in step 3 or 4

<!-- api:generated GET /journey/packages/{package_id}/entries/{step} -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |
| `step` | path | integer | yes | The step number: 3 or 4 |

<!-- /api:generated -->

## `GET /journey/packages/{package_id}/plan-row` — read the published plan's row

<!-- api:generated GET /journey/packages/{package_id}/plan-row -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `package_id` | path | string | yes | The package id, as the monitoring and project calls show it; it contains a slash |

<!-- /api:generated -->

Values are read from the plan's table by column, in English or Spanish plans. `words` gives the column and the text behind each one.

## `GET /journey/projects/{project_id}/ppsd-reading` — read the published PPSD

<!-- api:generated GET /journey/projects/{project_id}/ppsd-reading -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | The World Bank project id, for example P181237 |

<!-- /api:generated -->

## `POST /journey/projects/{project_id}/ppsd-reading` — read a PPSD file

<!-- api:generated POST /journey/projects/{project_id}/ppsd-reading -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `project_id` | path | string | yes | The World Bank project id, for example P181237 |

**Request body** (`multipart/form-data`)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `file` | string | yes | The PPSD: PDF, Word or text, up to 50 MB |

<!-- /api:generated -->

Both propose values for `PUT ppsd`; neither saves anything. Each value has the words it came from, and its page in a PDF.
