-- project_profile: one row per project, the project facts the backend reads. Rebuilt from silver on every run.
CREATE TABLE IF NOT EXISTS {gold}.project_profile (
  `project_id` STRING NOT NULL,
  `name` STRING,
  `country_code` STRING,
  `country_name` STRING,
  `region` STRING,
  `sector` STRING,
  `lending_instrument` STRING,
  `commitment_usd` DOUBLE,
  `approval_date` DATE,
  `closing_date` DATE,
  `status` STRING,
  `implementing_agency` STRING,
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
