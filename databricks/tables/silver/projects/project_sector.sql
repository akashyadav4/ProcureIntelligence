-- project_sector: key (project_id, sector_code). Keys and links are checked by src/prism_data/checks, not by the database.
CREATE TABLE IF NOT EXISTS {silver}.project_sector (
  `project_id` STRING NOT NULL,
  `sector_code` STRING NOT NULL,
  `share_percent` DECIMAL(5,2) NOT NULL,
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
