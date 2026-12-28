-- organisation: firms (individuals are not listed)
CREATE TABLE IF NOT EXISTS {silver}.organisation (
  `organisation_id` STRING,
  `name` STRING,
  `kind` STRING,
  `country_code` STRING,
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
