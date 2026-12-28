-- notice_obs: one version of a notice
CREATE TABLE IF NOT EXISTS {silver}.notice_obs (
  `notice_id` STRING,
  `notice_version` INT,
  `notice_type` STRING,
  `status` STRING,
  `published_on` DATE,
  `deadline_on` DATE,
  `bid_reference` STRING,
  `description` STRING,
  `category` STRING,
  `method_code` STRING,
  `country_code` STRING,
  `language` STRING,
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
