-- project_change: restructurings and closing dates of a project. Key (project_id, change_type, changed_on)
CREATE TABLE IF NOT EXISTS {silver}.project_change (
  `project_id` STRING,
  `change_type` STRING,
  `changed_on` DATE,
  `description` STRING,
  `new_closing_date` DATE,
  `doc_id` STRING,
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
