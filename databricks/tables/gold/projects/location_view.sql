-- location_view: where projects work (made-up test rows are left out)
CREATE TABLE IF NOT EXISTS {gold}.location_view (
  `location_id` STRING,
  `project_id` STRING,
  `name` STRING,
  `country_code` STRING,
  `latitude` DOUBLE,
  `longitude` DOUBLE,
  `precision` STRING,
  `is_approximate` BOOLEAN,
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
