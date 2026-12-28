MERGE INTO {silver}.location AS t
USING (
  SELECT location_id, source_place_id, source_location_id, name, country_code, latitude, longitude, admin1_name, admin2_name, geometry_type, coordinate_source, precision, is_approximate, confidence, collected_on, verified_on, admin_code,
         _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP) AS _as_of,
         first_seen AS _public_from, true AS _public_from_estimated, 'public' AS _classification,
         sha2(to_json(struct(location_id, source_place_id, source_location_id, name, country_code, latitude, longitude, admin1_name, admin2_name, geometry_type, coordinate_source, precision, is_approximate, confidence, collected_on, verified_on, admin_code)), 256) AS _row_hash, _load_id
  FROM (
    SELECT *, row_number() OVER (PARTITION BY location_id ORDER BY _ingested_at DESC, _source_ref) AS pick
    FROM (
      SELECT sha2(nullif(trim(get_json_object(body, "$['GEO Loc ID']")), ''), 256) AS location_id,
        nullif(trim(get_json_object(body, "$['Place ID']")), '') AS source_place_id,
        nullif(trim(get_json_object(body, "$['GEO Loc ID']")), '') AS source_location_id,
        nullif(trim(get_json_object(body, "$['GEO Loc Name']")), '') AS name,
        nullif(trim(get_json_object(body, "$['WBG Country Key']")), '') AS country_code,
        CASE WHEN coalesce(try_cast(get_json_object(body, "$['GEO Latitude Number']") AS DECIMAL(9,6)), 0) = 0 AND coalesce(try_cast(get_json_object(body, "$['GEO Longitude Number']") AS DECIMAL(9,6)), 0) = 0 THEN NULL ELSE try_cast(get_json_object(body, "$['GEO Latitude Number']") AS DECIMAL(9,6)) END AS latitude,
        CASE WHEN coalesce(try_cast(get_json_object(body, "$['GEO Latitude Number']") AS DECIMAL(9,6)), 0) = 0 AND coalesce(try_cast(get_json_object(body, "$['GEO Longitude Number']") AS DECIMAL(9,6)), 0) = 0 THEN NULL ELSE try_cast(get_json_object(body, "$['GEO Longitude Number']") AS DECIMAL(9,6)) END AS longitude,
        nullif(trim(get_json_object(body, "$['Admin Unit1 Name']")), '') AS admin1_name,
        nullif(trim(get_json_object(body, "$['Admin Unit2 Name']")), '') AS admin2_name,
        'point' AS geometry_type,
        'publisher' AS coordinate_source,
        'unknown' AS precision,
        true AS is_approximate,
        CAST(NULL AS DECIMAL(4,3)) AS confidence,
        CAST(NULL AS DATE) AS collected_on,
        CAST(NULL AS DATE) AS verified_on,
        CAST(NULL AS STRING) AS admin_code,
        _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.geo_locations__locations) WHERE rn = 1)
    )
    WHERE location_id IS NOT NULL
  )
  WHERE pick = 1
) AS s
ON t.location_id = s.location_id
WHEN MATCHED AND t._row_hash <> s._row_hash THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
