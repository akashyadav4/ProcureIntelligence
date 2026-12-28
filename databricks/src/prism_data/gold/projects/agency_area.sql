INSERT OVERWRITE {gold}.agency_area
SELECT country_code, agency, place,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(country_code, agency, place)), 256), _load_id
FROM {silver}.agency_area
