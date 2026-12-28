INSERT OVERWRITE {gold}.location_view
SELECT location_id, project_id, name, country_code, latitude, longitude, precision, is_approximate,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(location_id, project_id, name, country_code, latitude, longitude, precision, is_approximate)), 256), _load_id
FROM (
SELECT l.location_id, p.project_id, l.name, l.country_code, CAST(l.latitude AS DOUBLE) AS latitude,
    CAST(l.longitude AS DOUBLE) AS longitude, l.`precision` AS precision, l.is_approximate,
    l._source, l._source_ref, l._ingested_at, l._load_id
  FROM {silver}.location l JOIN {silver}.project_location p ON p.location_id = l.location_id
  WHERE coalesce(l.name, '') NOT LIKE 'MADE-UP%'
)
