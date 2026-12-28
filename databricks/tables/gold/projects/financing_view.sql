-- financing_view: loans and credits with latest balances
CREATE TABLE IF NOT EXISTS {gold}.financing_view (
  `financing_id` STRING,
  `project_id` STRING,
  `financier` STRING,
  `status` STRING,
  `principal_usd` DOUBLE,
  `disbursed_usd` DOUBLE,
  `undisbursed_usd` DOUBLE,
  `balance_as_of` DATE,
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
