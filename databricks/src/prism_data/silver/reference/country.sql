MERGE INTO {silver}.country AS t
USING (
  SELECT country_code, name, kind, region, iso2_code, iso3_code,
         _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP) AS _as_of,
         first_seen AS _public_from, true AS _public_from_estimated, 'public' AS _classification,
         sha2(to_json(struct(country_code, name, kind, region, iso2_code, iso3_code)), 256) AS _row_hash, _load_id
  FROM (
    SELECT *, row_number() OVER (PARTITION BY country_code ORDER BY _ingested_at DESC, _source_ref) AS pick
    FROM (
      SELECT get_json_object(body, '$.countrycode[0]') AS country_code,
        coalesce(nullif(trim(get_json_object(body, '$.countryshortname')), ''), get_json_object(body, '$.countrycode[0]')) AS name,
        CASE WHEN get_json_object(body, '$.countrycode[0]') RLIKE '^[A-Z]{2}$' THEN 'country' ELSE 'region' END AS kind,
        nullif(trim(get_json_object(body, '$.regionname')), '') AS region,
        CAST(NULL AS STRING) AS iso2_code,
        CAST(NULL AS STRING) AS iso3_code,
        _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.projects_api__projects) WHERE rn = 1)
    )
    WHERE country_code IS NOT NULL
  )
  WHERE pick = 1
) AS s
ON t.country_code = s.country_code
WHEN MATCHED AND t._row_hash <> s._row_hash THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
