# Design: the Procurement Specialist journey, thin end to end

Date: 2026-12-21. Status: draft for approval. Builds on `docs/proposal/ppsd-rule-pack-spec.md` (the PPSD record and rule pack) and the journeys document `PRISM Procurement Journeys.html` (the 8 specialist steps).

## 1. Intent

A Bank procurement specialist can follow one package through all eight steps of their journey in PRISM, from supporting the PPSD to learning from the outcome, and see at each step what PRISM checked, what it could not check, and where each statement came from. PRISM recommends and verifies; the specialist decides and signs.

Why now: the journeys document is the picture of PRISM for this user, and today only steps 1 and 3 exist in any form. The aim is a path a specialist (or a reviewer watching a demo) can walk end to end on a real package.

## 2. Goals, non-goals, anti-goals

**Goals**
- Every one of the 8 steps has a working panel on the package page, reached from a journey rail.
- The rule-based parts are real and cited: thresholds, the three review routes, PPSD content rules, plan-against-PPSD rules, award timing.
- A planning brief the specialist signs, which is then locked.
- Outcome capture, so planned versus actual is stored.
- Each panel says plainly what is checked by rule, what is not checked yet, and from which edition of which document.

**Non-goals (today)**
- Reading a bidding document and comparing it with the Standard Procurement Document (step 4, C13). Reading an evaluation report's tables (step 5). Both need document extraction that does not exist.
- PDF extraction of the PPSD. Entry is by form; extraction is a later add-on.
- Specialist versus Task Team Leader roles. Today's roles (`planner`, `admin`) stay.
- The Task Team Leader journey, Project Watch, contract-change detection.

**Anti-goals** (a failure even if it works)
- PRISM states or implies that something was approved, cleared or compliant. It only reports what the rules found.
- PRISM ranks bidders or makes adverse findings about a bidder (stated in the journeys document).
- A value is shown that has no source words, or a missing value is guessed.
- A step panel looks finished when it only checks part of what the journey promises.

## 3. Constraints

- Runs inside the existing app: Next.js workspace (`frontend/app/workspace`), FastAPI backend (`backend/src/procintel`), DuckDB files per concern (`core/paths.py`).
- Every API follows the existing pattern: routes under `api/routes/`, schemas, `docs/api` guide, pytest in `backend/tests`.
- Roles: planner to use, admin to edit the rule pack (as in `auth/`).
- Rules and thresholds are data, versioned, with source document, edition and paragraph.
- The working tree has many uncommitted changes on `feature/new-work`; new files must not depend on them.

## 4. Approaches considered

**Where the journey lives.** (a) A journey rail across the top of the existing package page. (b) A separate "Journey" area. **Chosen: (a).** It reuses the package context and the chat companion's navigation; (b) duplicates both.

**Where rules and records live.** (a) A backend `journey/` module with its own DuckDB file. (b) Browser-only state. **Chosen: (a).** Locking a signed brief and keeping cited findings needs server records; (b) cannot do that.

**Scope today.** (A) Thin end to end across all 8 steps. (B) Deep on steps 1 to 3 and 7. **Chosen: (A)** by the user, with steps 4 and 5 limited to rule checks and an explicit "not checked yet" list.

## 5. The design

### 5.1 The journey rail

A strip of 8 steps on the package page, above the existing tabs. Each step shows one of: *not started*, *in progress*, *done by you* (a person confirmed or signed), and a count of open findings. Selecting a step shows its panel. The existing tabs stay. A new tab value `journey` is added to `packageTabs` in `pixie/companion-navigation.ts` so the chat companion can open it.

Every panel has the same frame: what this step is for (one line), what PRISM checked (with rule IDs), what PRISM did not check, the findings with accept / edit / reject, and the sources.

### 5.2 The eight panels

| # | Step | What the panel does today | Built from |
|---|---|---|---|
| 1 | Support the PPSD | Evidence pack: comparable packages (methods, bid counts, durations), lessons from completion reports and evaluations with citations, data gaps stated in the pack (for example "no award data FY2017–19"). The pack can be exported. | Existing comparables, lessons, `monitoring/views`, `/freshness`. New: a gaps list. |
| 2 | Review the PPSD | Form to enter the PPSD record (4.1 and 4.2 of the rule-pack spec), each value with its source words. Runs R-01 to R-03 (routes), R-10 to R-14 and R-27 (content). Shows the OPRC route and the CPO submission contents when R-03 is true. | New `journey` module. |
| 3 | Clear the Procurement Plan | Links each plan row to a PPSD contract (proposed, then confirmed). Shows, per plan activity, the benchmark (median and P80 days with the number of comparables, and a warning under 10), runs the date-logic and threshold rules and R-20 to R-26 beside the existing model-judged plan checks. Each finding is accepted, edited or rejected with a reason. | `plancheck/`, `packages/plan_source`, new rules. |
| 4 | Prior review of bidding documents | Deterministic checks only: bidding period against the 30-Business-Day minimum for open international competition (Regulations 5.36), method consistency with the plan, Rated Criteria and two envelopes (5.50, 6.29) where the PPSD says they apply. Lists what is not checked: clause-level comparison with the SPD. | New rules, entered dates. |
| 5 | Review the evaluation report | The specialist enters the report's key facts (bids received, evaluation date, recommended award, amount). PRISM checks date order and standstill start, compares the entered figures with the World Bank award records for the package where they exist and shows any conflict side by side, and compares the bid count with comparable packages as context only. States that it never ranks bidders. | Existing `prediction/similar`, `stats`; new rules. |
| 6 | Award, standstill and complaints | From the notification date, calculates: standstill end (10 Business Days, 5.79), debrief request deadline (3, 5.81), debrief due (5, 5.82), Contract Award Notice due (10, 5.93). Lists where no standstill applies (5.80). Records complaints the specialist enters. | New calculator, checklist data. |
| 7 | Sign the planning brief | Assembles a brief from the confirmed findings and evidence, each line tagged with its source, with a data cut-off and source coverage block. An optional narrative comes from the existing cited-answer pipeline and appears only with its sources. The brief can be started from any panel, since the journey says "any decision point". Checks that must pass before signing are listed. Signing records name, time and a content hash and locks that version. | New. Reuses Word export for download. |
| 8 | Learn from the outcome | Planned versus actual dates per milestone, compared with the benchmark, and an intervention log with result, stored as a labelled case against the PPSD contract and plan row. | New. Reuses the timeline for planned dates. |

### 5.2a Review against the journeys document

Checked step by step against the specialist journey in `PRISM Procurement Journeys.html`. Changes already made in the table above: the exportable evidence pack (1), per-activity benchmarks and date logic (3), source-record conflicts (5), brief coverage block, narrative and any-point access (7), and the labelled case (8).

Further changes and decisions:

- **Step applicability by review route and method.** The journeys document's flows show that prior-review steps (Bank no-objection to bidding documents and to the evaluation report) do not exist under post review, and that consulting QCBS, goods RFQ and works RFB differ. The rail shows a step as *not applicable* with the reason when the plan row's review type or method makes it so, and as *sampled* under post review. Without this the rail would send a post-review specialist through steps that never happen.
- **Rule lookup (C15).** Steps 4 and 6 promise "guidance retrieved with its effective date" and "asks PRISM which rules apply and gets the cited paragraph". Today: each rule carries its document, edition, effective date and paragraph, and every panel has a "Which rules apply here?" list that opens those rules with a link to the source PDF. Free-text policy search stays out of scope.
- **Feedback (C10).** Core for the specialist in steps 7 and 8. Each finding and each brief gets a useful or not useful rating, stored through the existing feedback store.
- **Comparables context (C23).** Core for the specialist. Bid counts and durations of similar packages appear as context in steps 2 and 5, never as a finding against a bidder.
- **Document inconsistency in the source.** The capability table marks contract-change detection (C17) and intervention logging (C20) as core for the specialist, but the specialist journey has no contract management step; only the Task Team Leader journey does. Today the specialist only gets C20 through step 8. Confirm what the journeys document intends before building C17.
- **Left out on purpose** (journeys document promises, design does not deliver today): SPD clause comparison and guidance diff (C12, C13), reading the evaluation report's attachments, complaints pulled from STEP, a "model shown only after it beats the median" gate for the predictive range (the existing forecast code is reused as is), and the consulting shortlist rule of 5 to 8 firms, which I have not verified against the Regulations.

### 5.3 Data (journey DuckDB file, `journey.duckdb`)

- `ppsd`, `ppsd_contract`: as in the rule-pack spec, versioned, never overwritten.
- `plan_link`: plan row to PPSD contract, who confirmed, when.
- `finding`: rule ID, rule pack version, source (document, edition, paragraph), tested values, result, proposed action, the specialist's decision and reason.
- `step_state`: per package and step, status and who last changed it.
- `award_record`: notification date, complaints, debrief dates entered for step 6.
- `eval_record`: the facts entered for step 5.
- `brief`: version, content, source tags, status (draft or signed), signed by, signed at, content hash.
- `outcome`: planned and actual dates per milestone, interventions, the benchmark at the time.
- `finding_feedback`: rating and comment per finding or brief (or the existing feedback store, with a new kind).

Rule pack: `backend/src/procintel/journey/rules/*.json`, loaded and validated at startup, with the pack version recorded on every finding.

### 5.4 API

New router `journey` under `api/routes/journey.py`:

- `GET/PUT /packages/{id}/journey` rail state.
- `PUT/GET /projects/{id}/ppsd` and `POST /projects/{id}/ppsd-checks`.
- `POST /packages/{id}/ppsd-link`.
- `POST /packages/{id}/checks/{step}` runs a step's rules and stores findings; `PATCH /findings/{id}` records accept, edit or reject.
- `PUT /packages/{id}/award`, `PUT /packages/{id}/evaluation`.
- `POST /packages/{id}/brief` (draft), `POST /packages/{id}/brief/sign`, `GET /packages/{id}/brief/export` (Word).
- `PUT /packages/{id}/outcome`.
- `GET /rule-pack` the active rules and editions.

### 5.5 Rules shipped today

From the rule-pack spec: R-01 to R-03, R-10 to R-14, R-20 to R-27. New for steps 4 to 6:

- **R-30 Bidding period.** Open international competition: at least 30 Business Days unless otherwise agreed with the Bank (Regulations 5.36).
- **R-31 Standstill.** Ten Business Days after the Notification of Intention to Award; the contract is not awarded before or during it (5.78, 5.79). No standstill for: a single bid in open competition, direct selection, call-off under a framework agreement, emergency situations (5.80).
- **R-32 Debrief.** Request within 3 Business Days; debrief within 5; a delayed debrief extends the standstill to 5 Business Days after it (5.81, 5.82); late requests do not extend it (5.84).
- **R-33 Contract Award Notice.** Published within 10 Business Days of notifying the successful bidder (5.93).

A Business Day is any official working day of the Borrower, excluding its official public holidays (Regulations glossary). The calculator therefore needs the Borrower country's working week and holidays. Default: Monday to Friday and an editable holiday list per country, shown on the panel so the specialist can correct it.

### 5.6 Signing

A brief can be signed only when: the PPSD record exists, no routing finding is `not_checkable` for a missing rating, and every finding is accepted, edited or rejected. Signing stores the signer, the time and a hash of the content, marks the version signed and read-only, and a later change creates version N+1. The signature is a record that this person confirmed this content in PRISM. It is not an approval or clearance and is labelled so.

### 5.7 Honest labelling

Each panel carries a fixed block: *Checked by rule*, *Not checked yet*. The not-checked lists are written once in the rule pack, not in the interface code, so they cannot drift from what is built. Step 4 lists: clause comparison with the SPD, guidance retrieval. Step 5 lists: reconciliation of prices and dates against the report's attachments. Step 6 lists: complaints read from STEP.

### 5.8 Testing

- Rule tests: each rule has pass, flag and not-checkable cases; the eight acceptance tests of the rule-pack spec; the worked threshold examples.
- Calculator tests for step 6 including weekends and the extended standstill.
- API tests for the router and for locking (a signed brief cannot be changed; edits create a new version).
- Frontend: component tests for the rail and one panel per step, in the style of the existing `*.test.ts` files; a browser walk of all eight steps on one package.

## 6. What is left to the builder

- Exact table and column types, endpoint response shapes, and the rule JSON schema.
- The visual layout of the rail and panels, within the existing World Bank design system styles in `globals.css`.
- How to propose plan-to-PPSD links (title and cost similarity is the starting point).
- Which sample package to use for the end-to-end walk; P181237 has a published PPSD and plan in `docs/ppsd-sources/`.

## 7. Calls I made (not agreed in conversation)

- Journey state lives in its own DuckDB file, like the feedback and jobs stores.
- PPSD entry is by form with source words; extraction is deferred.
- Step 5 takes entered facts rather than reading the report.
- Holiday handling is a per-country editable list, default Monday to Friday with no holidays, and the panel says so.
- The signed brief is labelled a record of confirmation, not an approval.
- Build order below.

## 8. Build order

1. Journey module skeleton, DuckDB file, rule loader, rule-pack endpoint.
2. R-01 to R-03, step applicability by review type, and the step 2 panel (PPSD form, routing findings).
3. Remaining PPSD and plan rules, step 3 panel.
4. Step 6 calculator and panel (self-contained and quick).
5. Steps 4 and 5 rules and panels.
6. Step 7 brief, signing and export.
7. Step 8 outcome.
8. Step 1 gaps list.
9. Journey rail, `journey` tab and companion navigation.
10. End-to-end walk on one package; fix what it shows.
