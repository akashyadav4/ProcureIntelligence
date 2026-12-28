-- project_theme: themes of each project (data model v2)
CREATE TABLE IF NOT EXISTS {silver}.project_theme (
  `project_id` STRING,
  `theme_id` STRING,
  `share_percent` DECIMAL(5,2),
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
