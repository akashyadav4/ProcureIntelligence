-- project_theme: themes of a project
CREATE TABLE IF NOT EXISTS {gold}.project_theme (
  `project_id` STRING,
  `theme_id` STRING,
  `name` STRING,
  `level` INT,
  `share_percent` DOUBLE,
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
