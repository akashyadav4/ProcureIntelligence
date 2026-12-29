-- plan_milestone_obs: planned and actual date of one step of a plan line. Key (project_id, doc_id, line_no, milestone)
CREATE TABLE IF NOT EXISTS {silver}.plan_milestone_obs (
  `project_id` STRING,
  `doc_id` STRING,
  `line_no` INT,
  `milestone` STRING,
  `sequence` INT,
  `planned_on` DATE,
  `actual_on` DATE,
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
