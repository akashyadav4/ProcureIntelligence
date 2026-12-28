-- theme: themes (data model v2)
CREATE TABLE IF NOT EXISTS {silver}.theme (
  `theme_id` STRING,
  `name` STRING,
  `level` INT,
  `parent_theme_id` STRING,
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
