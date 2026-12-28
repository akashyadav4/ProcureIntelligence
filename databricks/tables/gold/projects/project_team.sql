-- project_team: team leads of a project
CREATE TABLE IF NOT EXISTS {gold}.project_team (
  `project_id` STRING,
  `member_no` INT,
  `name` STRING,
  `email` STRING,
  `role` STRING,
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
