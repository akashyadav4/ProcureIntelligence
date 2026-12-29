-- loan_balance: a loan at the end of a month. Key (financing_id, period_end)
CREATE TABLE IF NOT EXISTS {silver}.loan_balance (
  `financing_id` STRING,
  `project_id` STRING,
  `period_end` DATE,
  `status` STRING,
  `disbursed_usd` DOUBLE,
  `undisbursed_usd` DOUBLE,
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
