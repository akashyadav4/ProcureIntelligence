# Spec: PPSD record and rule pack

Status: draft for review (2026-12-21). Written from the sources listed at the end, which are saved in `docs/ppsd-sources/`.

## 1. Why

The journeys document (`PRISM Procurement Journeys.html`) has the Procurement Specialist review the PPSD and clear the Procurement Plan,
and has the Task Team Leader submit to the Chief Procurement Officer (CPO) when a contract reaches the OPRC thresholds. PRISM has none of
this today. The PPSD appears only in `docs/proposal/ppsd-risk-rows.md`. `plancheck/` reviews a plan row on its own and never compares it with a PPSD.

This spec adds two things:

1. **A PPSD record per project**: the strategy's decisions, held as data with the words they came from.
2. **A rule pack**: deterministic checks, each citing the regulation paragraph and edition, that compare the plan with the PPSD and decide
   which review routes apply.

PRISM recommends and verifies. It never clears, approves or decides. Every finding is a suggestion a person accepts, edits or rejects.

## 2. Scope

In scope: capabilities C11 (Procurement Plan review) and C15 (policy and guidance retrieval) for the PPSD and plan steps of both personas.

Out of scope here: document quality review (C12, C13), the signed brief (C07), Project Watch (C16), contract changes (C17, C18).
Section 9 says where each of those will plug in.

## 3. How the PPSD and the plan relate (source rules)

- The Borrower prepares the PPSD and the Procurement Plan (PP) during project preparation. The PPSD comes first and the PP is based on it.
- The PPSD describes the approach for at least the first 18 months. It justifies every selection method used in the PP.
- The PP covers the first 18 months, is agreed before loan negotiations end, and is updated at least every 12 months.
- The PP carries, per contract: description, selection method, evaluation approach and criteria, cost estimate, time schedule,
  Bank review requirements and procurement documents.
- Most projects use the **short-form** PPSD. The **long form** (8 sections) is required when any contract is over the Table I thresholds.
- Bank review of the PPSD: the Bank reviews and approves the PPSD as part of loan negotiations (Regulations 4.3), and the PPSD is updated at least annually. For projects with OPRC-level procurement, the Task Team
  Leader sends the PPSD to the CPO, who clears it within 7 Business Days (Bank Procedure, July 2026, Annex I, 6.3). The August 2025 PPSD
  guidance says "no formal clearance"; that line predates the September 2025 change that gave the CPO this authority.

## 4. Data model

### 4.1 `ppsd` (one current record per project, versioned)

| Field | Type | Notes |
|---|---|---|
| `project_id` | text | World Bank project ID, e.g. P181237 |
| `form` | enum `short`, `long` | as stated in the document. The two Bank templates differ (see 4.4). |
| `version` | int | each upload or edit makes a new version; never overwritten |
| `document_date` | date | from the document, if given |
| `overall_risk_rating` | enum `low`, `moderate`, `substantial`, `high`, null | a project-level rating stated in the PPSD narrative (the long-form template has no field for it; the sample puts it in Section 2). Per-contract ratings are on `ppsd_contract`. |
| `risk_rating_source` | text | the words it came from |
| `covers_months` | int, null | stated coverage of the plan, normally 18 |
| `early_market_engagement` | enum `planned`, `not_planned`, `not_stated` | |
| `rated_criteria_described` | bool, null | criteria and weightings described |
| `local_labour_assessment` | enum `present`, `absent`, `not_applicable`, `not_stated` | works under international competition |
| `source_document_id` | text | link to the stored file |
| `created_by`, `created_at` | | who entered or confirmed it |

### 4.2 `ppsd_contract` (one row per contract in the PPSD summary table)

This is the machine-readable part: Section 8 of the long form, Section 7 of the short-form samples (the "summary of PPSD to inform the PAD" table).

| Field | Type | Notes |
|---|---|---|
| `ppsd_id`, `row_no` | | |
| `title` | text | |
| `category` | enum `works`, `goods`, `non_consulting`, `consulting_firm`, `consulting_individual`, `un_agency` | |
| `estimated_cost_usd` | number, null | |
| `review_type` | enum `prior`, `post`, null | |
| `competition` | enum `international`, `national`, `open`, `limited`, `direct`, null | as stated |
| `selection_method` | text | RFB, RFP, RFQ, QCBS, QBS, FBS, LCS, CQS, INDV, Direct, … |
| `evaluation_method` | text | rated criteria, lowest evaluated cost, … |
| `risk_rating` | enum `low`, `moderate`, `substantial`, `high`, null | short-form summary table, column "Risk Rating" |
| `bank_oversight` | enum `prior`, `post`, null | short-form summary table, column "Bank Oversight"; the long-form summary is free text and has none |
| `contract_type`, `pricing_mechanism`, `supplier_relationship`, `price_adjustment` | text, null | long-form Section 6 attribute table |
| `selection_arrangement` | text, null | competitive dialogue, PPP, framework agreement, e-reverse auction, force account, CDD, UN agency, etc. |
| `envelopes`, `stages`, `bafo`, `negotiation` | text/bool, null | market approach rows of the same table |
| `qualification` | enum `pre`, `post`, `initial_selection`, null | |
| `evaluation_selection_method` | text, null | QCBS, FBS, LCS, QBS, CQS, Direct |
| `cost_evaluation`, `domestic_preference`, `rated_criteria` | text, null | adjusted bid price or life-cycle cost; national or international; criteria listed |
| `contract_management_approach`, `kpis` | text, null | long form only |
| `justification` | text, null | the PPSD's reason for the method |
| `source_text` | text | the words in the document the row came from |

Every extracted value keeps its source words. A value whose words are not found in the document is dropped, as `plancheck/extract.py` already does for plan rows.

A contract that appears only in the low-value, low-risk table (long-form Section 7, short-form "Preferred Arrangement") is stored with
`low_value_low_risk = true` and only the columns that table has: activity, category, estimated cost, procurement arrangement.

### 4.3 Plan row

The existing plan row (`packages/plan_source.py`, `packages/plan_table.py`) already carries method, review type, estimate, dates and responsible unit.
The Bank's Procurement Plan template (textual part) adds plan-level fields: implementing agency, date of the plan and the period covered. Store
`plan_date` and `period_from`, `period_to` per project plan; R-26 uses them.
Add a link `ppsd_contract_id` (nullable) from a plan row to the PPSD contract it implements. Matching is proposed by PRISM (title and cost similarity)
and confirmed by a person.

### 4.4 What the two Bank templates give us

Checked against the Bank's long-form and short-form templates (current files from the Procurement Framework page, saved in `docs/ppsd-sources/`):

- **Long form** has 8 sections: Project Overview; Strategic Assessment of Operating Context and Borrower Capability (with market research);
  Procurement Risk Analysis; Stakeholder Analysis; Procurement Objectives; Procurement Approach Options and Recommendations; Preferred Arrangement
  for Low-Value Low-Risk Activities; Summary of PPSD to support the PAD. Section 6 holds one attribute table per contract. The Section 8 summary is free text.
- **Short form** has the same logic, a shorter strategic assessment, and a Section "Summary of PPSD to inform Bank's preparation of the PAD" that is
  a table with **Risk Rating** and **Bank Oversight** per contract.
- Neither template has a field for a project-level risk rating. The risk register (long form Section 3) scores each risk by likelihood times impact (A*B),
  which is not the low/moderate/substantial/high procurement risk rating the thresholds need. Treat the two as different things.
- Both templates still point to the **2024 guidance edition**; the guidance itself is now the Fourth Edition (August 2025).

## 5. Rule pack

Rules are data in `plancheck/rules/ppsd_rules.json`, not code, so each can be edited, switched off, and versioned, like `checks.json`.
Every rule has:

```
id, name, severity (info | flag), applies_to, inputs, test, message,
source: { document, edition, effective_date, paragraph }
```

A finding returns: `rule_id`, `rule_pack_version`, `source` (document, edition, paragraph), the values that were tested, the result, and the
proposed action. Results are `pass`, `flag`, `not_checkable` (a needed value is missing: say which). Never infer a missing value.

### 5.1 Routing rules (which review route applies)

Three different threshold tables exist. They must stay separate in code and in the UI.

| Rule | Question | Source |
|---|---|---|
| **R-01 Long-form PPSD** | Does any contract exceed the Table I threshold for its type and the project's risk rating? | PPSD Guidance, Fourth Edition (Aug 2025), Table I |
| **R-02 Bank prior review** | Is this contract at or above the prior review threshold for its type and risk? | Bank Procedure (effective 1 Jul 2026), Annex I, Table 1 |
| **R-03 OPRC level** | Is this contract at or above the OPRC clearance threshold? If any contract is, the PPSD goes to the CPO. | Bank Procedure, Annex I, Table 2 and 6.3 |

Thresholds, US$ millions (verify each against the sources before release):

- **R-01 Table I** (low, moderate, substantial, high): works 200, 115, 75, 50; goods, IT and non-consulting 125, 75, 50, 30; consulting 40, 30, 20, 15.
- **R-02 Table 1** (high, substantial, moderate, low): works 5 and 10 for the other three; goods, IT and non-consulting 1.5, 2, 4, 6;
  consulting firms 0.5, 1, 2, 4; consulting individuals 0.2, 0.3, 0.4, 0.5.
- **R-03 Table 2**: works 50 (substantial or high) and 125 (low or moderate); goods, IT, non-consulting, all UN agency contracts and consulting 25 for all ratings.

Output of R-03 when true: "Contract X is OPRC-level. The Task Team Leader submits the PPSD, risk rating, and where they apply the Evaluation Criteria and
local labour findings to the CPO; the CPO clears within 7 Business Days of submission." It does not say the clearance happened.

### 5.2 PPSD content rules

| Rule | Test | Source |
|---|---|---|
| **R-10 Early market engagement** | Each international competitive contract at or above US$10M has its Early Market Engagement plan and approach detailed in the PPSD (`early_market_engagement = planned`). | Regulations 4.4; Bank Procedure Annex I, 2.2(a) |
| **R-11 Rated Criteria** | International competitive procurement where Bank SPDs are required (excluding pharmaceuticals, vaccines and commodities) has Rated Criteria described, evaluated in two envelopes. A one-envelope process is not appropriate with Rated Criteria. | Regulations 5.50, 6.28, 6.29 |
| **R-12 Local labour** | International competitive works contracts where SPDs are required have the local labour market assessment, any special circumstances, and the proposed KPIs documented in the PPSD. | Regulations 5.54; Annex V, 3.14 and 3.15; Bank Procedure Annex I, 2.2(c) and 6.3 |
| **R-14 Rated Criteria weighting** | The stated weighting is inside the permitted range for the contract's risk and value. High or substantial risk, high value: 50 to 80%; high or substantial, low value: 60 to 100%; moderate or low, high value: 10 to 40%; moderate or low, low value: 20 to 30%. Contracts at or above US$10M are high value. | Regulations 5.50 |
| **R-13 Risk rating present** | A procurement risk rating (low, moderate, substantial, high) is stated for the project or for each contract, since it decides R-01 to R-03. A likelihood-times-impact score from the risk register does not count. | Annex I, 6.3 |

### 5.3 Plan against PPSD rules

| Rule | Test |
|---|---|
| **R-20 Coverage** | Every plan row links to a PPSD contract, and every PPSD contract in the first 18 months has a plan row. Unmatched on either side is a flag. |
| **R-21 Method justified** | The plan row's selection method has a `justification` in the linked PPSD contract. |
| **R-22 Method consistent** | Plan method equals PPSD method. Different is a flag, with both values and their source words. |
| **R-23 Review type consistent** | Plan review type equals the PPSD's `bank_oversight` where the PPSD states it, and does not contradict R-02 (a contract at or above the prior review threshold cannot be post review). |
| **R-24 Competition consistent** | Plan competition type equals PPSD competition type. |
| **R-25 Cost consistent** | Plan estimate within a configurable tolerance (default 10%) of the PPSD estimate. Outside it is a flag, not an error. |
| **R-26 Horizon** | The plan period (`period_from` to `period_to`) normally covers at least the first 18 months of implementation. The plan date is no more than 12 months old (the 12-month interval is from the PPSD guidance; the Regulations only say updates are submitted for approval). | Regulations 4.5; PPSD Guidance |
| **R-27 PPSD current** | The PPSD version date is no more than 12 months old. | Regulations 4.3 |

Rules R-20 to R-26 need the plan row and the PPSD contract to be linked. Until they are linked, report `not_checkable` and say why.

## 6. How a person uses it

1. **Enter the PPSD.** The Specialist uploads the PPSD or the Bank's short-form template. PRISM extracts the fields with their source words and
   shows them for confirmation. The Specialist edits or rejects each field. Only confirmed fields feed the rules.
2. **Confirm links.** PRISM proposes which plan row matches which PPSD contract. The Specialist confirms.
3. **Run the checks.** PRISM returns findings grouped as Routing (R-01 to R-03), PPSD content (R-10 to R-14, R-27), and Plan against PPSD (R-20 to R-26).
   Each finding can be accepted, edited or rejected, with a reason. Decisions are logged with the name and time.
4. **Submit.** The Task Team Leader sees the routing summary and the evidence for the CPO submission. The submission itself stays outside PRISM.

Every screen states the rule pack version, the regulation edition, and that findings are suggestions.

## 7. API

- `PUT /projects/{id}/ppsd` create a version from an upload or confirmed fields.
- `GET /projects/{id}/ppsd` current version, with its history.
- `POST /packages/{id}/ppsd-link` confirm or clear the plan-to-PPSD link.
- `POST /projects/{id}/ppsd-checks` run the rule pack; returns findings with sources.
- `GET /rule-pack` the active rules, thresholds and editions. Admin edits a rule through the existing configuration route and gets a new version.

Role: planner for use, admin for editing the rule pack, as in `auth/`. A new Specialist and Task Team Leader split (journeys doc) is a separate piece of work.

## 8. Acceptance tests

1. A works contract of US$60M with substantial risk returns R-03 true. The same contract with moderate risk returns R-03 false.
2. A works contract of US$60M gives R-02 true at every risk rating, since the prior review threshold is 5 or 10.
3. A consulting firm contract of US$1M with substantial risk returns R-02 true (threshold 1) and R-03 false.
4. Table I, long form: a US$80M works contract at substantial risk (threshold 75) returns R-01 true; at moderate risk (115) it returns false.
5. A plan row whose method differs from the linked PPSD contract returns R-22 flag showing both values and their source words.
6. A PPSD with no stated risk rating returns `not_checkable` for R-01 to R-03, with R-13 flagged. It never defaults a rating.
7. A value extracted from a document must have source words found in that document, or it is dropped.
8. The sample PPSDs in `docs/ppsd-sources/` extract their Section 7 summary table without invented rows. Check the P181237 (FSM PFM II) sample: the goods, consulting and non-consulting subtotals are US$115,000, US$4,021,070 and US$900,000, and the grand total is US$5,036,070.

## 9. Where later capabilities plug in

- **Signed brief (C07)**: the findings and their sources become the evidence section of the brief and of the CPO submission pack.
- **Project Watch (C16)**: a plan row's linked PPSD contract is the baseline for "is this on track".
- **Document review (C12, C13)**: the rule pack's source references are reused for bidding documents.
- **Outcome capture (C21)**: planned versus actual is recorded against the PPSD contract as well as the plan row.

## 10. Open questions

1. **Thresholds drift.** The Procedure's OPRC thresholds changed in June 2026. Who owns re-checking Tables 1, 2 and I when the Bank issues a new edition?
2. **Review type in long-form PPSDs.** Only the short-form summary table has Bank Oversight. For a long-form PPSD, review type must come from the plan, so R-23 can only check it against R-02.
3. **PPSD source.** Public PPSDs are sometimes published only as PDF with scanned tables. Do we also take structured entry?
4. **STEP.** The plan is in STEP. Is a read link available, or is the plan always entered by upload?
5. **Early Market Engagement** has a Bank factsheet and its own rules; this spec only checks that one is planned.
6. **Personas.** The auth roles are planner and admin. The Specialist and Task Team Leader views of the same findings need a role decision.

## Sources

- PPSD Procurement Guidance, Fourth Edition, August 2025: `docs/ppsd-sources/guidance-2025-08.pdf`
- Bank Procedure, Procurement in IPF and Other Operational Procurement Matters, effective 1 July 2026: `docs/ppsd-sources/bank-procedure-2026.pdf`
- PPSD long-form template: `docs/ppsd-sources/template-long-form.docx`
- PPSD short-form template, current: `docs/ppsd-sources/template-short-form-current.docx` (an older 2023 "Attachment 20" copy is `template-short-form.docx`)
- Procurement Plan template (textual part): `docs/ppsd-sources/template-procurement-plan.docx`
- Sample PPSDs: P181237 (two files) and P181957 draft in `docs/ppsd-sources/`
- Procurement Regulations for IPF Borrowers, Seventh Edition, September 2025: `docs/ppsd-sources/regulations-7th-2025-09.pdf`. Checked paragraphs 4.1 to 4.6, 5.50, 5.54, 6.28, 6.29 and Annex V, 2.3 and 3.14 to 3.16 (section 11).

## 11. Verification against the Regulations (Seventh Edition, September 2025)

| Spec statement | Result |
|---|---|
| PPSD required for every IPF project, proportionate to risk, value and complexity | Confirmed, 4.1 |
| PPSD justifies the selection methods in the Procurement Plan | Confirmed, 4.2 |
| Bank reviews and approves the PPSD as part of loan negotiations; PPSD updated at least annually | Confirmed, 4.3. The earlier wording "no formal clearance" in the guidance does not match this: the Regulations say approval. |
| Early Market Engagement for international competitive contracts at or above US$10M, detailed in the PPSD | Confirmed, 4.4 |
| Plan agreed before negotiations, normally covers at least 18 months, bound by the Legal Agreement, published after no-objection | Confirmed, 4.5 |
| Plan contents (description, methods, evaluation approach, costs, schedules, review requirements, documents) | Confirmed, 4.6 |
| Rated Criteria for international SPD procurement, two envelopes, excluding pharmaceuticals, vaccines, commodities | Confirmed, 5.50 and 6.29 |
| Rated Criteria weighting ranges by risk and value; US$10M is high value | Added as R-14, 5.50 |
| Local labour assessment and KPIs documented in the PPSD for international works | Confirmed, Annex V 3.14 and 3.15, and 5.54 |

**Corrections made from this check**
- R-11 cited 6.29 and 6.31 for two envelopes. 6.31 is about two-stage procurement. The right references are 6.28 and 6.29.
- R-12's source was the Bank Procedure alone. The requirement is in the Regulations, so it now cites them first.
- The "advertised on or after 1 March 2025" date comes from the PPSD guidance footnote, not from the Seventh Edition, whose 5.50 gives no date.
  R-11 now drops the date. Rated Criteria for tenders advertised before the change is a question to settle if PRISM reviews older packages.
- The 12-month plan update interval is in the guidance, not the Regulations. R-26 says so.
- New rules: R-14 (weightings) and R-27 (PPSD current).

**Not verified**
- The Annex X evaluation criteria detail, which 5.50 points to.
- Which version of the Regulations applied to a given historic package.
