INSERT OVERWRITE {silver}.project_rating
SELECT project_id, report_no, reported_on, rating, value, doc_id,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, report_no, reported_on, rating, value, doc_id)), 256), _load_id
FROM (
SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, try_cast(get_json_object(body, '$.report_no') AS INT) AS report_no, try_cast(get_json_object(body, '$.reported_on') AS DATE) AS reported_on, nullif(trim(get_json_object(body, '$.rating')), '') AS rating, nullif(trim(get_json_object(body, '$.value')), '') AS value, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'project_rating'
)
