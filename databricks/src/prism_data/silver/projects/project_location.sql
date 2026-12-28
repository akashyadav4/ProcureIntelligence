MERGE INTO {silver}.project_location AS t
USING (
  SELECT project_id, location_id,
         _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP) AS _as_of,
         first_seen AS _public_from, true AS _public_from_estimated, 'public' AS _classification,
         sha2(to_json(struct(project_id, location_id)), 256) AS _row_hash, _load_id
  FROM (
    SELECT *, row_number() OVER (PARTITION BY project_id, location_id ORDER BY _ingested_at DESC, _source_ref) AS pick
    FROM (
      SELECT nullif(trim(get_json_object(body, "$['Project ID']")), '') AS project_id,
        sha2(nullif(trim(get_json_object(body, "$['GEO Loc ID']")), ''), 256) AS location_id,
        _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.geo_locations__locations) WHERE rn = 1)
      WHERE get_json_object(body, "$['Project ID']") IN (SELECT project_id FROM {silver}.project)
    )
    WHERE project_id IS NOT NULL AND location_id IS NOT NULL
  )
  WHERE pick = 1
) AS s
ON t.project_id = s.project_id AND t.location_id = s.location_id
WHEN MATCHED AND t._row_hash <> s._row_hash THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
