MERGE INTO {silver}.sector AS t
USING (
  SELECT sector_code, name, major_sector_code, major_sector_name,
         _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP) AS _as_of,
         first_seen AS _public_from, true AS _public_from_estimated, 'public' AS _classification,
         sha2(to_json(struct(sector_code, name, major_sector_code, major_sector_name)), 256) AS _row_hash, _load_id
  FROM (
    SELECT *, row_number() OVER (PARTITION BY sector_code ORDER BY _ingested_at DESC, _source_ref) AS pick
    FROM (
      SELECT scode AS sector_code,
        sname AS name,
        mcode AS major_sector_code,
        get(transform(filter(from_json(get_json_object(body, '$.mjsector_namecode'), 'array<struct<name:string,code:string>>'), x -> x.code = mcode), x -> x.name), 0) AS major_sector_name,
        _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (
    SELECT pid, sname, pct, body, _source, _source_ref, _ingested_at, first_seen, _load_id,
      get(transform(filter(from_json(get_json_object(body, '$.sector_namecode'), 'array<struct<name:string,code:string>>'), x -> x.name = sname), x -> x.code), 0) AS scode,
      get(transform(filter(from_json(get_json_object(body, '$.sector'), 'array<struct<Name:string,code:string>>'), x -> x.Name = sname), x -> x.code), 0) AS mcode
    FROM (
      SELECT get_json_object(body, '$.id') AS pid, coalesce(get_json_object(body, '$.sector1.Name'), split_part(get_json_object(body, '$.sector1'), '!$!', 1)) AS sname,
             try_cast(coalesce(get_json_object(body, '$.sector1.Percent'), split_part(get_json_object(body, '$.sector1'), '!$!', 2)) AS DECIMAL(5,2)) AS pct, body, _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.projects_api__projects) WHERE rn = 1)
      UNION ALL
      SELECT get_json_object(body, '$.id') AS pid, coalesce(get_json_object(body, '$.sector2.Name'), split_part(get_json_object(body, '$.sector2'), '!$!', 1)) AS sname,
             try_cast(coalesce(get_json_object(body, '$.sector2.Percent'), split_part(get_json_object(body, '$.sector2'), '!$!', 2)) AS DECIMAL(5,2)) AS pct, body, _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.projects_api__projects) WHERE rn = 1)
      UNION ALL
      SELECT get_json_object(body, '$.id') AS pid, coalesce(get_json_object(body, '$.sector3.Name'), split_part(get_json_object(body, '$.sector3'), '!$!', 1)) AS sname,
             try_cast(coalesce(get_json_object(body, '$.sector3.Percent'), split_part(get_json_object(body, '$.sector3'), '!$!', 2)) AS DECIMAL(5,2)) AS pct, body, _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.projects_api__projects) WHERE rn = 1)
      UNION ALL
      SELECT get_json_object(body, '$.id') AS pid, coalesce(get_json_object(body, '$.sector4.Name'), split_part(get_json_object(body, '$.sector4'), '!$!', 1)) AS sname,
             try_cast(coalesce(get_json_object(body, '$.sector4.Percent'), split_part(get_json_object(body, '$.sector4'), '!$!', 2)) AS DECIMAL(5,2)) AS pct, body, _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.projects_api__projects) WHERE rn = 1)
      UNION ALL
      SELECT get_json_object(body, '$.id') AS pid, coalesce(get_json_object(body, '$.sector5.Name'), split_part(get_json_object(body, '$.sector5'), '!$!', 1)) AS sname,
             try_cast(coalesce(get_json_object(body, '$.sector5.Percent'), split_part(get_json_object(body, '$.sector5'), '!$!', 2)) AS DECIMAL(5,2)) AS pct, body, _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.projects_api__projects) WHERE rn = 1)
    )
    WHERE sname <> ''
  )
      WHERE scode IS NOT NULL AND mcode IS NOT NULL
    )
    WHERE sector_code IS NOT NULL
  )
  WHERE pick = 1
) AS s
ON t.sector_code = s.sector_code
WHEN MATCHED AND t._row_hash <> s._row_hash THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
