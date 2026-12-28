-- plan_milestone: planned and actual dates of a plan activity. Key (project_id, activity_ref, milestone)
CREATE TABLE IF NOT EXISTS {silver}.plan_milestone (
  `project_id` STRING,
  `activity_ref` STRING,
  `package_id` STRING,
  `milestone` STRING,
  `sequence` INT,
  `planned_on` DATE,
  `actual_on` DATE,
  `doc_id` STRING,
  `plan_date` DATE,
  `pdf_page` INT,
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
