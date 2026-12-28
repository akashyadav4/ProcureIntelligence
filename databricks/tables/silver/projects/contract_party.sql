-- contract_party: suppliers on a contract
CREATE TABLE IF NOT EXISTS {silver}.contract_party (
  `contract_id` STRING,
  `party_no` INT,
  `organisation_id` STRING,
  `supplier_name` STRING,
  `supplier_country_code` STRING,
  `share_usd` DECIMAL(20,2),
  `is_individual` BOOLEAN,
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
