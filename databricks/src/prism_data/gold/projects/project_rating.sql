INSERT OVERWRITE {gold}.project_rating
SELECT project_id, report_no, reported_on, rating, value, doc_id,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, report_no, reported_on, rating, value, doc_id)), 256), _load_id
FROM {silver}.project_rating
