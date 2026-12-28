-- project_location: key (project_id, location_id). Keys and links are checked by src/prism_data/checks, not by the database.
CREATE TABLE IF NOT EXISTS {silver}.project_location (
  `project_id` STRING NOT NULL,
  `location_id` STRING NOT NULL,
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
