-- country: key (country_code). Keys and links are checked by src/prism_data/checks, not by the database.
CREATE TABLE IF NOT EXISTS {silver}.country (
  `country_code` STRING NOT NULL,
  `name` STRING NOT NULL,
  `kind` STRING NOT NULL,
  `region` STRING,
  `iso2_code` STRING,
  `iso3_code` STRING,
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
