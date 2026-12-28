-- package: one thing being bought
CREATE TABLE IF NOT EXISTS {silver}.package (
  `package_id` STRING,
  `project_id` STRING,
  `description` STRING,
  `category` STRING,
  `method_code` STRING,
  `review_type` STRING,
  `status` STRING,
  `framework` STRING,
  `reference` STRING,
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
