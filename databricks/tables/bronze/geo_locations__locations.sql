-- As received. Rows are only added; a rerun with the same content adds nothing.
CREATE TABLE IF NOT EXISTS {bronze}.geo_locations__locations (
  _source STRING NOT NULL,
  _source_ref STRING NOT NULL,
  _ingested_at TIMESTAMP NOT NULL,
  _load_id STRING NOT NULL,
  content_hash STRING NOT NULL,
  body STRING NOT NULL
) USING DELTA
