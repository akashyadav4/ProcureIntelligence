-- plan_version: one published procurement plan of a project. Key (project_id, doc_id)
CREATE TABLE IF NOT EXISTS {silver}.plan_version (
  `project_id` STRING,
  `doc_id` STRING,
  `version_no` INT,
  `plan_date` DATE,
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
