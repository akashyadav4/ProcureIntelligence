INSERT OVERWRITE {silver}.notice
SELECT notice_id, project_id, url,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(notice_id, project_id, url)), 256), _load_id
FROM (
SELECT nullif(trim(get_json_object(body, '$.id')), '') AS notice_id, nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id,
    concat('https://projects.worldbank.org/en/projects-operations/procurement-detail/', nullif(trim(get_json_object(body, '$.id')), '')) AS url, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.procnotices__notices) WHERE rn = 1)
)
