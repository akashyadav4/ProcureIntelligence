-- project_rating: ratings in the progress reports. Key (project_id, report_no, rating)
CREATE TABLE IF NOT EXISTS {silver}.project_rating (
  `project_id` STRING,
  `report_no` INT,
  `reported_on` DATE,
  `rating` STRING,
  `value` STRING,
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
