INSERT OVERWRITE {silver}.agency_area
SELECT country_code, agency, place,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(country_code, agency, place)), 256), _load_id
FROM (
SELECT nullif(trim(get_json_object(body, '$.country_code')), '') AS country_code, nullif(trim(get_json_object(body, '$.agency')), '') AS agency, nullif(trim(get_json_object(body, '$.place')), '') AS place, _source, _source_ref, _ingested_at, _load_id
FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.reference__agency_area) WHERE rn = 1
)
