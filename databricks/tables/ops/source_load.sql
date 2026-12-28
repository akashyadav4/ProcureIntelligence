-- source_load: key (load_id). Keys and links are checked by src/prism_data/checks, not by the database.
CREATE TABLE IF NOT EXISTS {ops}.source_load (
  `load_id` STRING NOT NULL,
  `source` STRING NOT NULL,
  `source_url` STRING NOT NULL,
  `retrieved_at` TIMESTAMP NOT NULL,
  `published_as_of` DATE,
  `checksum` STRING,
  `row_count` INT NOT NULL,
  `licence` STRING NOT NULL,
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
