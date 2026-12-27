# Public data for PRISM: first version, ER diagram and data model

The first version only, taken from the full [public-data-model.md](public-data-model.md) on 2026-12-26. Tables, columns
and rules are the same in both. If they ever differ, the full model is right.

## 1. Summary

- **Size:** 18 entities in 32 tables, plus 3 support tables: **35 tables** and 291 columns, not counting the standard
  columns in section 6.
- **Links:** 51 enforced by the database and 3 checked when data is loaded.
- **Top-level entity:** Project. Country sits above it and links the sources that have no project.
- **Tested:** loaded with real data, 4,258,833 rows. 47 of 48 checks passed; the other found 26 projects in
  one country with no indicator values. See [public-data-test-report.md](public-data-test-report.md).
- **Not final:** ten assumptions need a procurement specialist (section 8). Q1, Q3, Q4 and Q5 could still change tables.
- **Most package links are suggestions.** Their accuracy has not been checked on a reviewed sample yet.
- **Restricted data:** `organisation` and `organisation_alias` hold names of individuals. Contract descriptions and notice
  text can contain them too.

## 2. ER diagram: the 18 entities

```mermaid
erDiagram
    COUNTRY["Country"]
    PROJECT["Project"]
    SECTOR["Sector"]
    CLOSING_DATE["Closing-date history"]
    LOAN["Loan, credit or grant"]
    LOCATION["Location"]
    PLAN["Procurement plan"]
    METHOD["Procurement method"]
    PACKAGE["Package"]
    NOTICE["Notice"]
    BID["Bid and bidder"]
    AWARD_ROW["Published award row"]
    CONTRACT["Contract and supplier"]
    ORGANISATION["Organisation"]
    DOCUMENT["Document"]
    PASSAGE["Passage"]
    RATING["Project rating"]
    INDICATOR["Country indicator"]
    COUNTRY |o--o{ PROJECT : "has"
    COUNTRY |o--o{ LOCATION : "contains"
    COUNTRY ||--o{ INDICATOR : "is measured by"
    COUNTRY |o--o{ NOTICE : "is named in"
    COUNTRY |o--o{ CONTRACT : "of borrower or supplier"
    COUNTRY |o--o{ BID : "of bidder"
    COUNTRY |o--o{ ORGANISATION : "is home of"
    PROJECT }o--o{ SECTOR : "is split across"
    PROJECT ||--o{ CLOSING_DATE : "reports"
    PROJECT ||--o{ LOAN : "is funded by"
    PROJECT }o--o{ LOCATION : "works at"
    PROJECT ||--o{ PLAN : "publishes"
    PROJECT ||--o{ PACKAGE : "buys"
    PROJECT ||--o{ NOTICE : "issues"
    PROJECT ||--o{ CONTRACT : "signs"
    PROJECT ||--o{ AWARD_ROW : "is named in"
    PROJECT }o--o{ DOCUMENT : "is covered by"
    PROJECT ||--o{ RATING : "receives"
    DOCUMENT ||--o| PLAN : "may be"
    DOCUMENT ||--o{ PASSAGE : "is split into"
    DOCUMENT |o--o{ RATING : "states"
    METHOD |o--o{ PLAN : "is planned in"
    METHOD |o--o{ PACKAGE : "is used by"
    METHOD |o--o{ NOTICE : "is named in"
    METHOD |o--o{ CONTRACT : "is used by"
    LOAN |o--o{ PLAN : "is named in"
    LOAN |o--o{ NOTICE : "is named in"
    PACKAGE |o--o{ PLAN : "is listed in"
    PACKAGE }o--o{ NOTICE : "is matched to"
    PACKAGE }o--o{ CONTRACT : "is matched to"
    NOTICE ||--o{ BID : "reports"
    NOTICE |o--o{ CONTRACT : "announces"
    CONTRACT ||--o{ AWARD_ROW : "is published as"
    ORGANISATION }o--o{ CONTRACT : "supplies"
    ORGANISATION }o--o{ BID : "takes part in"
```

**Line ends:** two bars mean exactly one; a circle and a bar, zero or one; a circle and a crow's foot, zero or more.

## 3. Entities, tables and sources

Source codes are the tab and row number in the PRISM Data Source Inventory: S is Structured, SS Semi-structured and U
Unstructured. Rows are from the test load.

| # | Entity | What it is | Tables (rows) | Inventory sources |
|---|---|---|---|---|
| 1 | **Country** | A borrower or supplier country, or a region | `country` (339) | S31 Code lists. No master list is held, so it is built from the codes in S7, S6, SS7 and the country indicators |
| 2 | **Project** | One World Bank project | `project` (28,682) | S7 Project metadata |
| 3 | **Sector** | A sector, and its share of each project | `sector` (245), `project_sector` (57,974) | S7 Project metadata |
| 4 | **Closing-date history** | Each closing date reported for a project over time | `project_closing_date_obs` (1,550) | S7 Project metadata (to confirm: our copy does not record its origin) |
| 5 | **Loan, credit or grant** | Money that funds a project, with its latest balance | `financing` (21,290) | S10 Loan and disbursement data |
| 6 | **Location** | A named place, and the projects working there | `location` (82,496), `project_location` (84,333) | S7 Project metadata, "GEO Locations" sheet (listed separately as S30) |
| 7 | **Procurement plan** | One version of a plan, its lines, and the planned and actual dates of each line | `plan_version` (118), `plan_activity_obs` (3,638), `plan_milestone_obs` (16,661) | SS2 Procurement plans |
| 8 | **Procurement method** | A way of buying, such as open competition | `procurement_method` (29) | S31 Code lists. Written by us from the methods in S6, SS2 and SS7 |
| 9 | **Package** | One thing to be bought. It joins plan, notice and contract | `package` (169,706), `package_alias` (181,109), `notice_package_link` (40,424), `contract_package_link` (193,271) | Built from SS2, SS7 and S6 |
| 10 | **Notice** | A published notice and its versions | `notice` (427,514), `notice_obs` (427,518) | SS7 Procurement and award notices |
| 11 | **Bid and bidder** | One bid read from an award notice, and the firms in it | `bid` (54,057), `bid_party` (59,157) | SS7 Award notices |
| 12 | **Published award row** | One row exactly as the World Bank published it | `award_obs` (510,141) | S6 Contract Awards |
| 13 | **Contract and supplier** | One signed contract, and each supplier on it | `contract` (495,381), `contract_party` (510,414) | S6 Contract Awards; SS7 for the contracts known only from notices |
| 14 | **Organisation** | A firm, joint venture or individual, and the names it appears under | `organisation` (321,014), `organisation_alias` (325,915) | Built from S6 and SS7 |
| 15 | **Document** | A disclosed document, its versions, and the projects it covers | `document` (535), `document_version` (535), `document_project` (537) | SS14 ISRs, U1 ICRs, U2 ICR Reviews, U8 PADs and project papers, U9 Restructuring papers, SS2 Plans |
| 16 | **Passage** | A piece of document text that can be searched and quoted | `passage` (31,260), `passage_embedding` (4,154) | Same documents, except plans |
| 17 | **Project rating** | One rating of a project on one date | `rating_obs` (119,068) | S8 ISR ratings, S27 IEG ratings, U1 ICRs |
| 18 | **Country indicator** | One indicator value for a country and year | `indicator_obs` (89,265) | S15 CPIA, S24 WGI, S18 Exchange rates |
| - | Support tables | Source spellings, code labels and the download each row came from | `code_alias` (417), `code_value` (64), `source_load` (22) | None. Built by us |

## 4. ER diagram: the 35 tables

Keys (PK) and linking columns (FK) only; section 7 has every column. Solid lines are enforced by the database, dotted
lines are checked when data is loaded.

```mermaid
erDiagram
    %% Country
    country["country"] {
        text country_code PK
    }
    %% Project
    project["project"] {
        text project_id PK
        text country_code FK
    }
    %% Sector
    sector["sector"] {
        text sector_code PK
    }
    project_sector["project_sector"] {
        text project_id PK,FK
        text sector_code PK,FK
    }
    %% Closing-date history
    project_closing_date_obs["project_closing_date_obs"] {
        text project_id PK,FK
        date reported_on PK
    }
    %% Loan, credit or grant
    financing["financing"] {
        text financing_id PK
        text project_id FK
    }
    %% Location
    location["location"] {
        text location_id PK
        text country_code FK
    }
    project_location["project_location"] {
        text project_id PK,FK
        text location_id PK,FK
    }
    %% Procurement plan
    plan_version["plan_version"] {
        text doc_id PK,FK
        text project_id FK
    }
    plan_activity_obs["plan_activity_obs"] {
        text doc_id PK,FK
        integer line_no PK
        text package_id FK
        text method_code FK
        text financing_id FK
    }
    plan_milestone_obs["plan_milestone_obs"] {
        text doc_id PK,FK
        integer line_no PK,FK
        text milestone PK
    }
    %% Procurement method
    procurement_method["procurement_method"] {
        text method_code PK
    }
    %% Package
    package["package"] {
        text package_id PK
        text project_id FK
        text method_code FK
    }
    package_alias["package_alias"] {
        text project_id PK,FK
        text source PK
        text reference PK
        text package_id FK
    }
    notice_package_link["notice_package_link"] {
        text notice_id PK,FK
        text package_id PK,FK
    }
    contract_package_link["contract_package_link"] {
        text contract_id PK,FK
        text package_id PK,FK
    }
    %% Notice
    notice["notice"] {
        text notice_id PK
        text project_id FK
    }
    notice_obs["notice_obs"] {
        text notice_id PK,FK
        integer notice_version PK
        text notice_type FK
        text method_code FK
        text country_code FK
        text financing_id FK
    }
    %% Bid and bidder
    bid["bid"] {
        text notice_id PK,FK
        integer bid_no PK
    }
    bid_party["bid_party"] {
        text notice_id PK,FK
        integer bid_no PK,FK
        integer member_no PK
        text organisation_id FK
        text country_code FK
    }
    %% Published award row
    award_obs["award_obs"] {
        text dataset PK
        text source_row_key PK
        date as_of PK
        text project_id FK
        text contract_id FK
    }
    %% Contract and supplier
    contract["contract"] {
        text contract_id PK
        text project_id FK
        text country_code FK
        text method_code FK
        text award_notice_id FK
    }
    contract_party["contract_party"] {
        text contract_id PK,FK
        integer party_no PK
        text organisation_id FK
        text supplier_country_code FK
    }
    %% Organisation
    organisation["organisation"] {
        text organisation_id PK
        text country_code FK
    }
    organisation_alias["organisation_alias"] {
        text source PK
        text source_key PK
        text organisation_id FK
    }
    %% Document
    document["document"] {
        text doc_id PK
    }
    document_version["document_version"] {
        text doc_id PK,FK
        integer doc_version PK
    }
    document_project["document_project"] {
        text doc_id PK,FK
        text project_id PK,FK
    }
    %% Passage
    passage["passage"] {
        text passage_id PK
        text doc_id FK
        integer doc_version FK
    }
    passage_embedding["passage_embedding"] {
        text passage_id PK,FK
        text embedding_model PK
    }
    %% Project rating
    rating_obs["rating_obs"] {
        text project_id PK,FK
        text source PK
        text rating_code PK,FK
        date rated_on PK
        integer report_seq PK
        text doc_id FK
    }
    %% Country indicator
    indicator_obs["indicator_obs"] {
        text country_code PK,FK
        text indicator_code PK,FK
        integer year PK
    }
    %% Support
    code_alias["code_alias"] {
        text list_name PK
        text source PK
        text source_value PK
    }
    code_value["code_value"] {
        text list_name PK
        text code PK
    }
    source_load["source_load"] {
        text load_id PK
    }
    %% Links the database enforces
    country |o--o{ project : "country_code"
    project ||--o{ project_sector : "project_id"
    sector ||--o{ project_sector : "sector_code"
    project ||--o{ project_closing_date_obs : "project_id"
    project ||--o{ financing : "project_id"
    project ||--o{ plan_version : "project_id"
    document ||--o| plan_version : "doc_id"
    package |o--o{ plan_activity_obs : "package_id"
    procurement_method |o--o{ plan_activity_obs : "method_code"
    financing |o--o{ plan_activity_obs : "financing_id"
    plan_version ||--o{ plan_activity_obs : "doc_id"
    plan_activity_obs ||--o{ plan_milestone_obs : "doc_id, line_no"
    project ||--o{ package : "project_id"
    procurement_method |o--o{ package : "method_code"
    project ||--o{ package_alias : "project_id"
    package ||--o{ package_alias : "package_id"
    procurement_method |o--o{ notice_obs : "method_code"
    financing |o--o{ notice_obs : "financing_id"
    country |o--o{ notice_obs : "country_code"
    notice ||--o{ notice_obs : "notice_id"
    project ||--o{ award_obs : "project_id"
    contract ||--o{ award_obs : "contract_id"
    project ||--o{ contract : "project_id"
    procurement_method |o--o{ contract : "method_code"
    country |o--o{ contract : "country_code"
    notice |o--o{ contract : "award_notice_id"
    contract ||--o{ contract_party : "contract_id"
    organisation |o--o{ contract_party : "organisation_id"
    country |o--o{ contract_party : "supplier_country_code"
    notice ||--o{ bid : "notice_id"
    organisation |o--o{ bid_party : "organisation_id"
    country |o--o{ bid_party : "country_code"
    bid ||--o{ bid_party : "notice_id, bid_no"
    country |o--o{ organisation : "country_code"
    organisation ||--o{ organisation_alias : "organisation_id"
    project ||--o{ document_project : "project_id"
    document ||--o{ document_project : "doc_id"
    document_version ||--o{ passage : "doc_id, doc_version"
    passage ||--o{ passage_embedding : "passage_id"
    project ||--o{ rating_obs : "project_id"
    document |o--o{ rating_obs : "doc_id"
    country |o--o{ location : "country_code"
    project ||--o{ project_location : "project_id"
    location ||--o{ project_location : "location_id"
    country ||--o{ indicator_obs : "country_code"
    package ||--o{ notice_package_link : "package_id"
    notice ||--o{ notice_package_link : "notice_id"
    package ||--o{ contract_package_link : "package_id"
    contract ||--o{ contract_package_link : "contract_id"
    project ||--o{ notice : "project_id"
    document ||--o{ document_version : "doc_id"
    %% Links checked when data is loaded
    code_value ||..o{ rating_obs : "rating_code"
    code_value ||..o{ indicator_obs : "indicator_code"
    code_value ||..o{ notice_obs : "notice_type"
```

**Not drawn**

- Every table links to `source_load` through `_load_id`.
- `code_alias` translates source spellings during loading. No table points to it.
- `location.admin_code` stays empty, because the table it needs comes in the second version.

## 5. How to read the tables

| Term | Meaning |
|---|---|
| Key | Part of what identifies a row. Never empty |
| Required: Yes | Never empty |
| Required: No | May be empty, because at least one source leaves it empty |
| Links to | The value must exist in that table |
| Allowed values | A list in section 9, or a range |
| Source | The public source the value comes from. After a colon: the field name the publisher uses |

Money columns ending in `_usd` are US dollars.

## 6. Standard columns

Every table has these. They are not repeated in section 7.

| Column | Type | Required | Meaning |
|---|---|---|---|
| `_source` | text | Yes | Dataset or API |
| `_source_ref` | text | Yes | Row, page or file in that source |
| `_ingested_at` | timestamp | Yes | When we loaded it |
| `_as_of` | timestamp | No | Date the publisher gives |
| `_public_from` | timestamp | Yes | First day it was public; our first load date when unknown |
| `_public_from_estimated` | boolean | Yes | True when that date is ours |
| `_classification` | text | Yes | Always `public` in this model |
| `_row_hash` | text | Yes | Shows whether the row changed |
| `_load_id` | text | No | The download in `source_load` |

## 7. Data model

### 7.1 Country

#### `country`

One country, region or former state.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `country_code` | text | Key |  |  | World Bank code | World Bank Projects |
| `name` | text | Yes |  |  | Display name | World Bank Projects |
| `kind` | text | Yes |  | List `country_kind` | Country, region, former state or other | Built by us |
| `region` | text | No |  |  | World Bank region | World Bank Projects |
| `iso2_code` | text | No |  |  | ISO code where one exists | Built by us |
| `iso3_code` | text | No |  |  | Needed for maps and outside data | World Bank Indicators API |

### 7.2 Project

#### `project`

One World Bank project. **Confirm Q8.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `project_id` | text | Key |  |  | P number | World Bank Projects |
| `name` | text | No |  |  | Name. Empty only on a placeholder | World Bank Projects |
| `country_code` | text | No | `country` |  | Links to country. Empty only on a placeholder | World Bank Projects |
| `status` | text | No |  | List `project_status` | Pipeline, active, closed, dropped | World Bank Projects |
| `approval_date` | date | No |  |  | Board approval | World Bank Projects |
| `closing_date` | date | No |  |  | Latest closing date. Flag when before approval (37 projects) | World Bank Projects |
| `effective_date` | date | No |  |  | When the loan took effect | World Bank Projects: Loan Effective Date |
| `lending_instrument` | text | No |  |  | Investment, policy or results financing. Known for 124 of 28,212 projects. Not in the project lists held; needs the full Projects API | World Bank Projects |
| `commitment_usd` | decimal(20,2) | No |  |  | Total commitment | World Bank Projects |
| `development_objective` | text | No |  |  | Used in search | World Bank Projects: Project Development Objective |
| `implementing_agency` | text | No |  |  | As written | World Bank Projects |
| `borrower` | text | No |  |  | As written | World Bank Projects |
| `environmental_category` | text | No |  | List `ea_category` | Older projects. **Confirm Q8:** meaning of D, F, H and U | World Bank Projects |
| `environmental_social_risk` | text | No |  | List `esf_risk` | Newer projects | World Bank Projects |
| `disclosed_on` | date | No |  |  | When it became public | World Bank Projects |
| `source_updated_on` | date | No |  |  | Publisher's last change | World Bank Projects |
| `is_placeholder` | boolean | Yes |  |  | True when a source names a project that the project list does not have | Built by us |

### 7.3 Sector

#### `sector`

Sector list.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `sector_code` | text | Key |  |  | Code | World Bank Projects |
| `name` | text | Yes |  |  | Name | World Bank Projects |
| `major_sector_code` | text | Yes |  |  | Parent code | World Bank Projects |
| `major_sector_name` | text | Yes |  |  | Parent name | World Bank Projects |

#### `project_sector`

Sector shares of a project.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `project_id` | text | Key | `project` |  | Project | World Bank Projects |
| `sector_code` | text | Key | `sector` |  | Sector | World Bank Projects |
| `share_percent` | decimal(5,2) | Yes |  | 0 to 100 | Share | World Bank Projects |

### 7.4 Closing-date history

#### `project_closing_date_obs`

Shows extensions.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `project_id` | text | Key | `project` |  | Project | World Bank Projects (to confirm) |
| `reported_on` | date | Key |  |  | Date we saw it | World Bank Projects (to confirm) |
| `closing_date` | date | Yes |  |  | Closing date reported | World Bank Projects (to confirm) |
| `previous_closing_date` | date | No |  |  | Date before the change | World Bank Projects (to confirm) |

### 7.5 Loan, credit or grant

#### `financing`

One loan, credit or grant.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `financing_id` | text | Key |  |  | Loan number | World Bank Projects |
| `project_id` | text | Yes | `project` |  | One project per loan | World Bank Projects |
| `number_as_written` | text | No |  |  | Original form | World Bank Projects |
| `financier` | text | Yes |  | List `financier` | IDA, IBRD, trust fund, co-financier | World Bank Projects |
| `borrower` | text | No |  |  | As written | Finances One, loan statements |
| `status` | text | No |  | List `loan_status` | Disbursing, repaid and so on | Finances One, loan statements |
| `principal_usd` | decimal(20,2) | No |  |  | Original amount | Finances One, loan statements |
| `disbursed_usd` | decimal(20,2) | No |  |  | Paid out so far | Finances One, loan statements |
| `balance_as_of` | date | No |  |  | Date the balances are for | Finances One, loan statements |
| `undisbursed_usd` | decimal(20,2) | No |  |  | Still to pay out | Finances One, loan statements |
| `cancelled_usd` | decimal(20,2) | No |  |  | Cancelled | Finances One, loan statements |
| `approval_date` | date | No |  |  | Approval | Finances One, loan statements |
| `effective_date` | date | No |  |  | 1900-01-01 means missing. Store 1 January 1900 as missing | Finances One, loan statements |
| `closing_date` | date | No |  |  | Loan closing | Finances One, loan statements |
| `last_disbursement_date` | date | No |  |  | Latest payment | Finances One, loan statements |

### 7.6 Location

#### `location`

One named place.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `location_id` | text | Key |  |  | Our own ID | Built by us |
| `source_place_id` | text | No |  |  | Publisher's place ID | World Bank Projects, GEO Locations: Place ID |
| `source_location_id` | text | Yes |  |  | Publisher's location ID | World Bank Projects, GEO Locations: GEO Loc ID |
| `name` | text | No |  |  | Place name. Blank on 2,415 rows | World Bank Projects, GEO Locations: GEO Loc Name |
| `country_code` | text | No | `country` |  | Country. Blank on 3,258: fill from the project unless it is regional | World Bank Projects, GEO Locations: WBG Country Key |
| `latitude` | decimal(9,6) | No |  | -90 to 90 | 0,0 means missing. Missing when both are 0 | World Bank Projects, GEO Locations: GEO Latitude Number |
| `longitude` | decimal(9,6) | No |  | -180 to 180 | 0,0 means missing. Missing when both are 0 | World Bank Projects, GEO Locations: GEO Longitude Number |
| `admin1_name` | text | No |  |  | Province or state | World Bank Projects, GEO Locations: Admin Unit1 Name |
| `admin2_name` | text | No |  |  | District | World Bank Projects, GEO Locations: Admin Unit2 Name |
| `geometry_type` | text | Yes |  | List `geometry_type` | Point today; line or area later | Built by us |
| `coordinate_source` | text | Yes |  | List `coordinate_source` | Where the point came from | Built by us |
| `precision` | text | Yes |  | List `precision` | Exact, district, province or country | Built by us |
| `is_approximate` | boolean | Yes |  |  | Shown on the map | Built by us |
| `confidence` | decimal(4,3) | No |  | 0 to 1 | How sure we are | Built by us |
| `collected_on` | date | No |  |  | When the point was recorded | Built by us |
| `verified_on` | date | No |  |  | Last check | Built by us |
| `admin_code` | text | No |  |  | Area that contains the point. Empty in this version: its table, `admin_area`, comes in the second | Built by us |

#### `project_location`

Places where a project works.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `project_id` | text | Key | `project` |  | Project | World Bank Projects, GEO Locations: Project ID |
| `location_id` | text | Key | `location` |  | Place | Built by us |

### 7.7 Procurement plan

#### `plan_version`

One published procurement plan.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `doc_id` | text | Key | `document` |  | Links to document | Procurement plans |
| `project_id` | text | Yes | `project` |  | Project | Procurement plans |
| `version_no` | integer | Yes |  |  | Order within the project | Procurement plans |
| `plan_date` | date | No |  |  | Date on the plan | Procurement plans |
| `disclosed_on` | date | No |  |  | When it became public | Procurement plans |
| `read_status` | text | Yes |  | List `read_status` | Read, partly read or failed | Procurement plans |

#### `plan_activity_obs`

One activity line in one plan. **Confirm Q7.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `doc_id` | text | Key | `plan_version` |  | Plan version | Procurement plans |
| `line_no` | integer | Key |  |  | Line in the plan | Built by us |
| `package_id` | text | No | `package` |  | Filled once matched | Built by us |
| `activity_ref` | text | No |  |  | Reference, corrected | Procurement plans |
| `activity_ref_as_read` | text | No |  |  | Reference exactly as read | Procurement plans |
| `description` | text | No |  |  | What is being bought | Procurement plans |
| `category` | text | No |  | List `category` | Goods, works, services | Procurement plans |
| `method_code` | text | No | `procurement_method` |  | Planned method | Procurement plans |
| `review_type` | text | No |  | List `review_type` | Prior or post review | Procurement plans |
| `market_approach` | text | No |  | List `market_approach` | Open, limited, national, international | Procurement plans |
| `procurement_process` | text | No |  | List `procurement_process` | Single or two stage | Procurement plans |
| `prequalification` | text | No |  | Y or N | Yes or no | Procurement plans |
| `component` | text | No |  |  | Project component | Procurement plans |
| `loan_number` | text | No |  |  | As written in the plan | Procurement plans |
| `estimated_usd` | decimal(20,2) | No |  |  | Planned cost | Procurement plans |
| `actual_usd` | decimal(20,2) | No |  |  | Zero means not signed. Zero is stored as missing unless the line is signed. **Confirm Q7** | Procurement plans |
| `status` | text | No |  | List `plan_status` | Pending, signed, cancelled | Procurement plans |
| `pdf_page` | integer | No |  |  | Where to check it | Procurement plans |
| `financing_id` | text | No | `financing` |  | Filled when the loan number matches | Built by us |

#### `plan_milestone_obs`

Planned and actual dates.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `doc_id` | text | Key | `plan_activity_obs` |  | Plan version | Procurement plans |
| `line_no` | integer | Key | `plan_activity_obs` |  | Activity line | Built by us |
| `milestone` | text | Key |  | List `milestone` | Stage name | Procurement plans |
| `sequence` | integer | Yes |  |  | Order of stages | Procurement plans |
| `planned_on` | date | No |  |  | Planned date. Load a stage only when it has a planned or actual date | Procurement plans |
| `actual_on` | date | No |  |  | Actual date. Flag when before project approval or after the plan date | Procurement plans |

### 7.8 Procurement method

#### `procurement_method`

Method list. **Confirm Q9.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `method_code` | text | Key |  |  | Code | Procurement notices |
| `name` | text | Yes |  |  | Name | Procurement notices |
| `applies_to` | text | No |  | List `method_scope` | Goods and works, or consultants | Built by us |
| `framework` | text | Yes |  | List `framework` | Before or after the July 2016 framework. **Confirm Q9** | Built by us |

### 7.9 Package

#### `package`

One procurement activity, joining plan, notice and contract. **Confirm Q1, Q3, Q9, Q10.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `package_id` | text | Key |  |  | Our own ID. One per STEP activity. **Confirm Q1** | Built by us |
| `project_id` | text | Yes | `project` |  | Project | Procurement plans; Procurement notices; Contract Awards |
| `description` | text | No |  |  | What is being bought | Procurement plans; Procurement notices; Contract Awards |
| `category` | text | No |  | List `category` | Goods, works, services | Procurement plans; Procurement notices; Contract Awards |
| `method_code` | text | No | `procurement_method` |  | Method | Procurement plans; Procurement notices; Contract Awards |
| `review_type` | text | No |  | List `review_type` | Prior or post review | Procurement plans; Procurement notices; Contract Awards |
| `status` | text | Yes |  | List `package_status` | Planned, open, awarded or cancelled. Worked out from the plan, notices and contracts. **Confirm Q10** | Built by us |
| `framework` | text | Yes |  | List `framework` | Before or after July 2016. **Confirm Q9** | Built by us |

#### `package_alias`

Every reference used for a package. **Confirm Q1.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `project_id` | text | Key | `project` |  | Project | Procurement plans; Procurement notices; Contract Awards |
| `source` | text | Key |  |  | Plan, notice or award | Built by us |
| `reference` | text | Key |  |  | Reference as written. Placeholders `N/A`, `0`, `-` and `.` are not loaded | Procurement plans; Procurement notices; Contract Awards |
| `package_id` | text | Yes | `package` |  | Our package | Built by us |
| `reference_kind` | text | Yes |  | List `reference_kind` | STEP, bid or plan reference | Built by us |

#### `notice_package_link`

Joins a notice to its package.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `notice_id` | text | Key | `notice` |  | Notice | Built by us |
| `package_id` | text | Key | `package` |  | Package | Built by us |
| `method` | text | Yes |  | List `link_method` | Reference, title or similar text | Built by us |
| `score` | decimal(4,3) | Yes |  | 0 to 1 | How sure we are | Built by us |
| `status` | text | Yes |  | List `review_status` | Suggested, confirmed or rejected. At most one confirmed package for a notice | Built by us |
| `reviewed_by` | text | No |  |  | Who checked | Built by us |
| `reviewed_at` | timestamp | No |  |  | When | Built by us |

#### `contract_package_link`

Joins a contract to its package. **Confirm Q2.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `contract_id` | text | Key | `contract` |  | Contract | Built by us |
| `package_id` | text | Key | `package` |  | Package | Built by us |
| `method` | text | Yes |  | List `link_method` | Reference or title | Built by us |
| `score` | decimal(4,3) | Yes |  | 0 to 1 | How sure we are | Built by us |
| `status` | text | Yes |  | List `review_status` | Suggested, confirmed or rejected. At most one confirmed package for a contract. **Confirm Q2** | Built by us |
| `reviewed_by` | text | No |  |  | Who checked | Built by us |
| `reviewed_at` | timestamp | No |  |  | When | Built by us |

### 7.10 Notice

#### `notice`

One published notice, whatever its version.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `notice_id` | text | Key |  |  | OP form | Procurement notices (DS00979): URL |
| `project_id` | text | Yes | `project` |  | Project | Procurement notices (DS00979): Project ID |
| `url` | text | Yes |  |  | Link for the user | Procurement notices (DS00979): URL |

#### `notice_obs`

One version of one notice.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `notice_id` | text | Key | `notice` |  | OP form | Procurement notices (DS00979): URL |
| `notice_version` | integer | Key |  |  | Our counter | Built by us |
| `notice_type` | text | Yes |  | List `notice_type` | Tender, interest, award | Procurement notices (DS00979): Notice Type |
| `status` | text | No |  | List `notice_status` | Published, revised, cancelled. API route only; DS00979 does not give it | Procurement notices |
| `published_on` | date | No |  |  | Publication | Procurement notices (DS00979): Publication Date |
| `deadline_on` | date | No |  |  | Bids due; not from DS00979 when equal to publication. Missing when DS00979 repeats the publication date; keep and flag when earlier | Procurement notices |
| `bid_reference` | text | No |  |  | Reference as written. API route only | Procurement notices |
| `description` | text | No |  |  | Title | Procurement notices (DS00979): Bid Description |
| `category` | text | No |  | List `category` | Goods, works, services | Procurement notices (DS00979): Procurement Category |
| `method_code` | text | No | `procurement_method` |  | Method | Procurement notices |
| `country_code` | text | No | `country` |  | Country | Procurement notices |
| `loan_number` | text | No |  |  | As written in the notice | Procurement notices |
| `language` | text | No |  |  | Language | Procurement notices |
| `notice_text` | text | No |  |  | Full text, contact details removed. API route only. Contact details removed | Procurement notices |
| `contract_signed_on` | date | No |  |  | Award notices only | Procurement notices |
| `signed_price` | decimal(20,2) | No |  |  | Award notices only | Procurement notices |
| `signed_currency` | text | No |  |  | Award notices only | Procurement notices |
| `contract_duration_days` | integer | No |  |  | Planned length of the contract | Procurement notices |
| `financing_id` | text | No | `financing` |  | Filled when the loan number matches | Built by us |

### 7.11 Bid and bidder

#### `bid`

One bid in an award notice.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `notice_id` | text | Key | `notice` |  | Award notice | Contract award notices |
| `bid_no` | integer | Key |  |  | Order in the notice | Contract award notices |
| `result` | text | Yes |  | List `bid_result` | Awarded, evaluated or rejected | Contract award notices |
| `currency` | text | No |  |  | Bid currency | Contract award notices |
| `price_at_opening` | decimal(20,2) | No |  |  | Read at opening. Text in the source. Convert to a number | Contract award notices |
| `evaluated_price` | decimal(20,2) | No |  |  | After evaluation. Text in the source. 610 of 49,989 hold words such as a firm name: store as missing and count | Contract award notices |
| `signed_price` | decimal(20,2) | No |  |  | Winner only. Text in the source. 568 of 18,521 hold words: store as missing and count | Contract award notices |
| `rejection_reason` | text | No |  |  | As written; handle with care | Contract award notices |
| `lists_scores` | boolean | Yes |  |  | Notice gives scores as well as prices | Contract award notices |

#### `bid_party`

Firms behind a bid.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `notice_id` | text | Key | `bid` |  | Award notice | Contract award notices |
| `bid_no` | integer | Key | `bid` |  | Bid | Contract award notices |
| `member_no` | integer | Key |  |  | Member of a joint venture | Contract award notices |
| `organisation_id` | text | No | `organisation` |  | Empty until resolved | Built by us |
| `bidder_name` | text | No |  |  | As written. Empty for individuals | Contract award notices |
| `source_supplier_id` | text | No |  |  | STEP supplier ID | Contract award notices |
| `country_code` | text | No | `country` |  | Country. Country name in the source: translate it | Contract award notices |
| `is_individual` | boolean | Yes |  |  | Hides the name | Contract award notices |

### 7.12 Published award row

#### `award_obs`

Award row exactly as published.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `dataset` | text | Key |  | List `award_dataset` | DS01004, DS04691 or DS00005 | Built by us |
| `source_row_key` | text | Key |  |  | Contract number, plus supplier ID | Contract Awards (DS00005): WB Contract Number; Contract Awards (DS01004): Contract Number |
| `as_of` | date | Key |  |  | Publisher's date | Contract Awards (DS00005): As of Date |
| `contract_number` | text | Yes |  |  | Contract number | Contract Awards (DS00005): WB Contract Number; Contract Awards (DS01004): Contract Number |
| `project_id` | text | Yes | `project` |  | Project | Contract Awards (DS00005): Project ID; Contract Awards (DS01004): Project ID |
| `reference` | text | No |  |  | Borrower's reference | Contract Awards (DS00005): Borrower Contract Reference Number; Contract Awards (DS01004): Borrower Contract Reference Number |
| `description` | text | No |  |  | Description | Contract Awards (DS00005): Contract Description; Contract Awards (DS01004): Contract Description |
| `category` | text | Yes |  |  | As written | Contract Awards (DS00005): Procurement Category |
| `method` | text | No |  |  | As written | Contract Awards (DS00005): Procurement Method |
| `review_type` | text | No |  |  | Not in DS01004 | Contract Awards (DS00005): Review type |
| `global_practice` | text | No |  |  | As written | Contract Awards (DS00005): Project Global Practice |
| `fiscal_year` | integer | Yes |  |  | As reported | Contract Awards (DS00005): Fiscal Year |
| `signed_on` | date | Yes |  |  | Signing date | Contract Awards (DS00005): Contract Signing Date; Contract Awards (DS01004): Contract Signing Date |
| `borrower_country` | text | Yes |  |  | As written | Contract Awards (DS00005): Borrower Country / Economy; Contract Awards (DS01004): Borrower Country / Economy |
| `supplier_id` | text | No |  |  | Not in DS01004 | Contract Awards (DS00005): Supplier ID |
| `supplier_name` | text | No |  |  | As written. Empty for individuals | Contract Awards (DS00005): Supplier; Contract Awards (DS01004): Supplier |
| `supplier_country` | text | No |  |  | As written | Contract Awards (DS00005): Supplier Country / Economy; Contract Awards (DS01004): Supplier Country / Economy |
| `amount_usd` | decimal(20,2) | Yes |  |  | This supplier's share | Contract Awards (DS00005): Supplier Contract Amount (USD); Contract Awards (DS01004): Supplier Contract Amount (US$) |
| `contract_id` | text | Yes | `contract` |  | The contract this row reports | Built by us |
| `is_individual` | boolean | Yes |  |  | When true, the supplier name is left empty here | Contract Awards |

### 7.13 Contract and supplier

#### `contract`

One signed contract. **Confirm Q4, Q5, Q9.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `contract_id` | text | Key |  |  | Dataset plus number. `DS00005:` and so on, or `NOTICE:` and the notice number. **Confirm Q5** | Contract Awards; Contract award notices |
| `project_id` | text | Yes | `project` |  | Project | Contract Awards; Contract award notices |
| `country_code` | text | No | `country` |  | Borrower country. Blank code on 9,403: fill from the country name | Contract Awards; Contract award notices |
| `description` | text | No |  |  | Description | Contract Awards (DS00005): Contract Description |
| `category` | text | No |  | List `category` | Goods, works, services | Contract Awards; Contract award notices |
| `method_code` | text | No | `procurement_method` |  | Method | Contract Awards; Contract award notices |
| `review_type` | text | No |  | List `review_type` | Prior or post review | Contract Awards; Contract award notices |
| `signed_on` | date | No |  |  | Signing date | Contract Awards; Contract award notices |
| `global_practice` | text | No |  |  | World Bank practice | Contract Awards (DS00005): Project Global Practice |
| `award_notice_id` | text | No | `notice` |  | Notice that announced it, when known | Contract Awards; Contract award notices |
| `fiscal_year` | integer | Yes |  |  | World Bank fiscal year | Contract Awards; Contract award notices |
| `amount_usd` | decimal(20,2) | No |  |  | Sum of supplier shares. Missing on contracts known only from a notice | Contract Awards; Contract award notices |
| `amount` | decimal(20,2) | No |  |  | Local amount, notice contracts only | Contract Awards; Contract award notices |
| `currency` | text | No |  |  | Currency of that amount | Contract Awards; Contract award notices |
| `amount_status` | text | Yes |  | List `amount_status` | Present, zero, negative or missing | Built by us |
| `origin` | text | Yes |  | List `contract_origin` | Award dataset or notice | Contract Awards; Contract award notices |
| `match_status` | text | Yes |  | List `contract_match` | Confirmed or unconfirmed | Built by us |
| `framework` | text | Yes |  | List `framework` | Before or after July 2016. before_2016 when the project was approved before 1 July 2016, otherwise unknown. **Confirm Q9** | Built by us |

#### `contract_party`

Suppliers on a contract.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `contract_id` | text | Key | `contract` |  | Contract | Contract Awards; Contract award notices |
| `party_no` | integer | Key |  |  | Order on the contract | Built by us |
| `organisation_id` | text | No | `organisation` |  | Empty until resolved | Built by us |
| `supplier_name` | text | No |  |  | As written. Empty for individuals | Contract Awards (DS00005): Supplier; Contract Awards (DS01004): Supplier |
| `supplier_country_code` | text | No | `country` |  | Place of registration | Contract Awards (DS00005): Supplier Country / Economy Code |
| `share_usd` | decimal(20,2) | No |  |  | This supplier's share. As published. Missing on contracts known only from a notice | Contract Awards (DS00005): Supplier Contract Amount (USD) |
| `is_individual` | boolean | Yes |  |  | Hides the name | Contract Awards |

### 7.14 Organisation

#### `organisation`

One firm, joint venture or individual. **Confirm Q6.**

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `organisation_id` | text | Key |  |  | Our own ID | Built by us |
| `name` | text | Yes |  |  | Most used name. Restricted for individuals: not in search or supplier summaries | Contract Awards; Contract award notices |
| `kind` | text | Yes |  | List `organisation_kind` | Firm, joint venture, individual | Contract Awards; Contract award notices |
| `country_code` | text | No | `country` |  | Main country. Empty for a joint venture when unclear. **Confirm Q6** | Contract Awards; Contract award notices |

#### `organisation_alias`

Every source name and ID.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `source` | text | Key |  |  | Which source | Contract Awards; Contract award notices |
| `source_key` | text | Key |  |  | Supplier ID, or name and country. For DS01004: name and country | Contract Awards; Contract award notices |
| `organisation_id` | text | Yes | `organisation` |  | Our organisation | Contract Awards; Contract award notices |
| `source_name` | text | Yes |  |  | Name as written. Restricted for individuals, as above | Contract Awards (DS00005): Supplier |
| `source_country` | text | No |  |  | Country as written | Contract Awards; Contract award notices |
| `method` | text | Yes |  | List `alias_method` | Same ID, same name or reviewed | Built by us |
| `score` | decimal(4,3) | Yes |  | 0 to 1 | How sure we are | Built by us |
| `reviewed_by` | text | No |  |  | Who checked | Built by us |
| `reviewed_at` | timestamp | No |  |  | When | Built by us |

### 7.15 Document

#### `document`

One published document, whatever its version.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `doc_id` | text | Key |  |  | Publisher's ID | Documents & Reports |
| `doc_type` | text | Yes |  |  | ICR, ISR, plan and so on | Documents & Reports |
| `report_no` | text | No |  |  | Printed report number | Documents & Reports |

#### `document_version`

One version of one document.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `doc_id` | text | Key | `document` |  | Publisher's ID | Documents & Reports |
| `doc_version` | integer | Key |  |  | Version | Documents & Reports |
| `title` | text | No |  |  | Title | Documents & Reports |
| `document_date` | date | No |  |  | Date on the document | Documents & Reports |
| `disclosed_on` | date | No |  |  | When it became public | Documents & Reports |
| `language` | text | No |  |  | Language | Built by us; Documents & Reports |
| `page_count` | integer | No |  |  | Pages | Documents & Reports |
| `replaced_on` | date | No |  |  | When a newer version came out | Documents & Reports |
| `pdf_url` | text | No |  |  | Link for the user | Documents & Reports |
| `text_url` | text | No |  |  | Text version | Documents & Reports |

#### `document_project`

A report can cover several projects.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `doc_id` | text | Key | `document` |  | Document | Documents & Reports |
| `project_id` | text | Key | `project` |  | Project | Documents & Reports |

### 7.16 Passage

#### `passage`

Searchable section of a document.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `passage_id` | text | Key |  |  | Our ID | Documents & Reports |
| `doc_id` | text | Yes | `document_version` |  | Document | Documents & Reports |
| `doc_version` | integer | Yes | `document_version` |  | Version | Documents & Reports |
| `sequence` | integer | Yes |  |  | Order in the document | Documents & Reports |
| `section` | text | No |  |  | Heading | Documents & Reports |
| `pdf_page` | integer | No |  |  | Page to open. Missing on 27,106 of 31,260 passages. Needed before a passage can be cited by page | Documents & Reports |
| `last_pdf_page` | integer | No |  |  | When it runs over a page | Documents & Reports |
| `paragraph` | text | No |  |  | Paragraph to cite | Documents & Reports |
| `context_line` | text | No |  |  | Says which document and section it is from | Documents & Reports |
| `printed_page` | text | No |  |  | Page to cite | Documents & Reports |
| `kind` | text | Yes |  | List `passage_kind` | Text or table | Documents & Reports |
| `language` | text | Yes |  |  | Language | Built by us; Documents & Reports |
| `text` | text | Yes |  |  | The words | Documents & Reports |
| `text_hash` | text | Yes |  |  | Shows if the text changed | Documents & Reports |

#### `passage_embedding`

Search by meaning.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `passage_id` | text | Key | `passage` |  | Passage | Built by us |
| `embedding_model` | text | Key |  |  | Model name | Built by us |
| `text_hash` | text | Yes |  |  | Text it was made from | Built by us |
| `vector` | vector | Yes |  |  | The vector | Built by us |

### 7.17 Project rating

#### `rating_obs`

One rating of a project.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `project_id` | text | Key | `project` |  | Project | ISR ratings; IEG ratings |
| `source` | text | Key |  | List `rating_source` | ISR, ICR or IEG | Built by us |
| `rating_code` | text | Key | `code_value`, checked on load |  | Which rating | ISR ratings |
| `rated_on` | date | Key |  |  | Date; IEG gives only a fiscal year. IEG gives only a fiscal year: use 30 June of that year and fill `evaluation_fiscal_year` | ISR ratings |
| `report_seq` | integer | Key |  |  | Separates two reports on one date. 1, or 2 when two reports give different values for one date | Built by us |
| `value` | text | Yes |  |  | Rating as written. Kept as written | ISR ratings; IEG ratings |
| `value_code` | text | No |  | List `rating_value` | Common scale | Built by us |
| `evaluation_type` | text | No |  | List `evaluation_type` | IEG only | IEG ratings |
| `evaluation_fiscal_year` | integer | No |  |  | IEG only | IEG ratings |
| `doc_id` | text | No | `document` |  | Report, when we hold it | ISR ratings |

### 7.18 Country indicator

#### `indicator_obs`

Governance, exchange rate and other yearly values.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `country_code` | text | Key | `country` |  | Country, translated | World Bank Indicators API |
| `indicator_code` | text | Key | `code_value`, checked on load |  | Indicator | World Bank Indicators API |
| `year` | integer | Key |  |  | Year | World Bank Indicators API |
| `value` | decimal(20,6) | Yes |  |  | Rows without a value are not loaded. A row without a value is not loaded | World Bank Indicators API |
| `source_updated_on` | date | No |  |  | Publisher's last change | World Bank Indicators API |

### 7.19 Support tables

#### `code_alias`

Translates one source spelling or code into ours.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `list_name` | text | Key |  |  | Country, sector, method, rating and so on | Built by us |
| `source` | text | Key |  |  | Which source uses it | Built by us |
| `source_value` | text | Key |  |  | Value as the source writes it | Contract Awards (DS00005): Procurement Method; World Bank Indicators API |
| `code` | text | Yes |  |  | Our code | Built by us |

#### `code_value`

Labels for short lists.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `list_name` | text | Key |  |  | Indicator, rating type, notice type, category, review type | Built by us |
| `code` | text | Key |  |  | Code | World Bank Indicators API; ISR ratings |
| `label` | text | Yes |  |  | Label shown to users | World Bank Indicators API; ISR ratings |
| `sort_order` | integer | No |  |  | Order for ratings and stages | Built by us |

#### `source_load`

One download of one source.

| Column | Type | Required | Links to | Allowed values | Meaning and rule | Source |
|---|---|---|---|---|---|---|
| `load_id` | text | Key |  |  | Our ID | Built by us |
| `source` | text | Yes |  |  | Dataset name | Download record |
| `source_url` | text | Yes |  |  | Address | Download record |
| `retrieved_at` | timestamp | Yes |  |  | When we fetched it | Download record |
| `published_as_of` | date | No |  |  | Publisher's own date | Download record |
| `checksum` | text | No |  |  | Proves the file has not changed. Empty when the source is an API call | Download record |
| `row_count` | integer | Yes |  |  | Rows received | Download record |
| `licence` | text | Yes |  |  | Terms of use, or "unknown" | Built by us |

## 8. Assumptions a procurement specialist must confirm

| # | Question | What the model assumes | Where | If the answer is different |
|---|---|---|---|---|
| **Q1** | Is one STEP activity always one package? | Yes | `package`, `package_alias` | Add a table between activity and package |
| **Q2** | Can one contract cover several packages? | No | `contract_package_link` | Allow several confirmed links. No table changes |
| **Q3** | Is a rebid the same package? | Yes. Until the second version adds rounds, a rebid with a new reference is stored as its own package | `package`; rounds come in the second version | A rebid becomes a new package that points to the first |
| **Q4** | Can several loans fund one contract, and must we show it? | Not modelled: public data does not say | `contract` | Add a contract-to-loan table |
| **Q5** | Is each call-off under a framework agreement its own contract? | Each published contract number is one contract | `contract` | Add a link from a call-off to its framework agreement |
| **Q6** | Which country does a joint venture belong to? | Left empty when unclear | `organisation` | Fill it with the lead member's country |
| **Q7** | Does an actual amount of zero in a plan mean "not signed yet"? | Yes, unless the line is signed | `plan_activity_obs` | Change the load rule only |
| **Q8** | What do environmental categories D, F, H and U mean? | Stored but not explained | `project` | Add labels. No table changes |
| **Q9** | Which rule says a project follows the 2016 Procurement Framework? | Approved before 1 July 2016 means the old rules. Anything later is marked unknown, because we do not hold the concept date | `package`, `contract`, `procurement_method` | Fill the unknown values. No table changes |
| **Q10** | Are planned, open, awarded and cancelled the right package statuses? | Yes, plus unknown | `package` | Change the list only |

Details and real examples: [public-data-specialist-questions.md](public-data-specialist-questions.md).

## 9. Allowed values

The database refuses anything else. Source spellings are translated first; the full model lists them.

| List | Values |
|---|---|
| `alias_method` | same_id, same_name_country, reviewed |
| `amount_status` | present, zero, negative, missing |
| `award_dataset` | DS01004, DS04691, DS00005 |
| `bid_result` | awarded, evaluated, rejected |
| `category` | Goods, Works, Consultant Services, Non-consulting Services |
| `contract_match` | confirmed, unconfirmed |
| `contract_origin` | award_dataset, award_notice |
| `coordinate_source` | publisher, geocoded, manual |
| `country_kind` | country, region, former_state, other |
| `ea_category` | A, B, C, D, F, H, U |
| `esf_risk` | Low, Moderate, Substantial, High |
| `evaluation_type` | ICRR, PPAR, PCR, EVM, PCN, PCM, CSSR |
| `financier` | IDA, IBRD, TF (trust fund), COFN (co-financier) |
| `framework` | before_2016, from_2016, both, unknown |
| `geometry_type` | point, line, area |
| `link_method` | exact_reference, title, similar_text, named_in_text, same_project, name_country |
| `loan_status` | Approved, Signed, Effective, Disbursing, Disbursing&Repaying, Fully Disbursed, Repaying, Fully Repaid, Fully Cancelled, Fully Transferred, Terminated |
| `market_approach` | Open, Open - National, Open - International, Limited, Limited - National, Limited - International, Direct, Direct - National, Direct - International |
| `method_scope` | goods_works, consultants, both |
| `milestone` | terms_of_reference, draft_documents, prequalification_documents, prequalification_evaluation, notice, expression_of_interest, shortlist_draft_rfp, documents_issued, rfp_issued, invitation_to_consultant, opening, technical_evaluation, evaluation, combined_evaluation, draft_negotiated_contract, signing, completion |
| `notice_status` | Draft, Published, Revised, Cancelled |
| `notice_type` | General Procurement Notice, Request for Expression of Interest, Invitation for Prequalification, Invitation for Bids, Contract Award, Small Contracts Award, Goods and Works Award |
| `organisation_kind` | firm, joint_venture, individual |
| `package_status` | planned, open, awarded, cancelled, unknown |
| `passage_kind` | text, table, figure |
| `plan_status` | Under Review, Pending Implementation, Under Implementation, Signed, Completed, Canceled, Terminated |
| `precision` | exact, district, province, country, unknown |
| `procurement_process` | Single Stage - One Envelope, Single Stage - Two Envelope |
| `project_status` | Pipeline, Active, Closed, Dropped |
| `rating_source` | ISR, ICR, IEG |
| `rating_value` | Highly Satisfactory, Satisfactory, Moderately Satisfactory, Moderately Unsatisfactory, Unsatisfactory, Highly Unsatisfactory, High, Substantial, Moderate, Modest, Low, Negligible, Not Rated, Not Applicable |
| `read_status` | read, partly_read, failed |
| `reference_kind` | step, bid, plan, unknown |
| `review_status` | suggested, confirmed, rejected |
| `review_type` | Prior, Post |

## 10. Checks on every load

| Check | Target |
|---|---|
| A contract, and a notice, has at most one confirmed package | 0 exceptions (**Confirm Q2** for contracts) |
| Every rating, indicator and notice code has a label in `code_value` | 0 missing |
| `contract.amount_usd` equals the sum of `contract_party.share_usd` | 0 differences |
| Every contract has at least one supplier, and every bid at least one bidder | 0 without |
| Every package and every organisation has at least one reference or name | 0 without |
| Unconfirmed contracts in any total | 0 |
| Placeholder projects, unmatched loans and unresolved suppliers | Counted and reported |
