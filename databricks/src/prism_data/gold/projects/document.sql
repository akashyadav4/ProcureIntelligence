INSERT OVERWRITE {gold}.document
SELECT doc_id, project_id, doc_type, title, published_on, url,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(doc_id, project_id, doc_type, title, published_on, url)), 256), _load_id
FROM {silver}.document
