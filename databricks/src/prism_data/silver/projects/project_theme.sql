INSERT OVERWRITE {silver}.project_theme
WITH tree AS (
  SELECT nullif(trim(get_json_object(body, '$.id')), '') AS project_id, from_json(get_json_object(body, '$.theme_list'), 'array<struct<code:string,name:string,percent:string,theme2:array<struct<code:string,name:string,percent:string,theme3:array<struct<code:string,name:string,percent:string>>>>>>') AS t, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.projects_api__projects) WHERE rn = 1)
),
l1 AS (SELECT project_id, a, _source, _source_ref, _ingested_at, _load_id FROM tree LATERAL VIEW explode(t) x AS a),
l2 AS (SELECT project_id, a.code AS parent, b, _source, _source_ref, _ingested_at, _load_id FROM l1 LATERAL VIEW explode(a.theme2) x AS b),
l3 AS (SELECT project_id, b.code AS parent, c, _source, _source_ref, _ingested_at, _load_id FROM l2 LATERAL VIEW explode(b.theme3) x AS c),
flat AS (
  SELECT project_id, a.code AS theme_id, a.name AS name, 1 AS level, CAST(NULL AS STRING) AS parent_theme_id, a.percent AS percent, _source, _source_ref, _ingested_at, _load_id FROM l1
  UNION ALL SELECT project_id, b.code, b.name, 2, parent, b.percent, _source, _source_ref, _ingested_at, _load_id FROM l2
  UNION ALL SELECT project_id, c.code, c.name, 3, parent, c.percent, _source, _source_ref, _ingested_at, _load_id FROM l3
)
SELECT project_id, theme_id, share_percent,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, theme_id, share_percent)), 256), _load_id
FROM (
SELECT project_id, theme_id, max(try_cast(percent AS DECIMAL(5,2))) AS share_percent,
         max(_source) AS _source, max(_source_ref) AS _source_ref, max(_ingested_at) AS _ingested_at, max(_load_id) AS _load_id
  FROM flat GROUP BY project_id, theme_id
)
