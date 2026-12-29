-- document: public documents of a project. Key (project_id, doc_id)
CREATE TABLE IF NOT EXISTS {silver}.document (
  `doc_id` STRING,
  `project_id` STRING,
  `doc_type` STRING,
  `title` STRING,
  `published_on` DATE,
  `url` STRING,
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
