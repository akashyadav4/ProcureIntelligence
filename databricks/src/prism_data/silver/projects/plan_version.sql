INSERT OVERWRITE {silver}.plan_version
SELECT project_id, doc_id, version_no, plan_date,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, doc_id, version_no, plan_date)), 256), _load_id
FROM (
SELECT project_id, doc_id, plan_date, row_number() OVER (PARTITION BY project_id ORDER BY plan_date, doc_id) AS version_no, _source, _source_ref, _ingested_at, _load_id
FROM (
  SELECT *, row_number() OVER (PARTITION BY project_id, doc_id ORDER BY _source_ref) AS line FROM (
  SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id, try_cast(get_json_object(body, '$.plan_date') AS DATE) AS plan_date, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'plan_activity')
) WHERE line = 1
)
