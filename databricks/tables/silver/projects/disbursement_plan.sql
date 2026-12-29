-- disbursement_plan: expected and paid disbursements by fiscal year. Key (project_id, fiscal_year)
CREATE TABLE IF NOT EXISTS {silver}.disbursement_plan (
  `project_id` STRING,
  `fiscal_year` INT,
  `original_usd` DOUBLE,
  `revised_usd` DOUBLE,
  `actual_usd` DOUBLE,
  `reported_on` DATE,
  `doc_id` STRING,
  _source STRING NOT NULL,
  _source_ref STRING NOT NULL,
  _ingested_at TIMESTAMP NOT NULL,
  _as_of TIMESTAMP,
  _public_from TIMESTAMP NOT NULL,
  _public_from_estimated BOOLEAN NOT NULL,
  _classification STRING NOT NULL,
  _row_hash STRING NOT NULL,
  _load_id STRING
) USING DELTA
