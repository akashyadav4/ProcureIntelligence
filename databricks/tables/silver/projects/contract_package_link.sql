-- contract_package_link: joins a contract to its package
CREATE TABLE IF NOT EXISTS {silver}.contract_package_link (
  `contract_id` STRING,
  `package_id` STRING,
  `method` STRING,
  `score` DECIMAL(4,3),
  `status` STRING,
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
