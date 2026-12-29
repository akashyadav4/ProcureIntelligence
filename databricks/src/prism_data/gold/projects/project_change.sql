INSERT OVERWRITE {gold}.project_change
SELECT project_id, change_type, changed_on, description, new_closing_date, doc_id,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, change_type, changed_on, description, new_closing_date, doc_id)), 256), _load_id
FROM {silver}.project_change
