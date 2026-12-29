-- a document can belong to several projects: one row for each
INSERT OVERWRITE {silver}.document
SELECT doc_id, project_id, doc_type, title, published_on, url,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(doc_id, project_id, doc_type, title, published_on, url)), 256), _load_id
FROM (
SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY project_id, doc_id ORDER BY _ingested_at DESC, _source_ref) AS place_in_line FROM (
SELECT nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id, nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, nullif(trim(get_json_object(body, '$.doc_type')), '') AS doc_type, nullif(trim(get_json_object(body, '$.title')), '') AS title, try_cast(get_json_object(body, '$.published_on') AS DATE) AS published_on, nullif(trim(get_json_object(body, '$.url')), '') AS url,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'document'
) WHERE doc_id IS NOT NULL) WHERE place_in_line = 1
)
