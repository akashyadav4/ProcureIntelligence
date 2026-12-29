INSERT OVERWRITE {gold}.disbursement_plan
SELECT project_id, fiscal_year, original_usd, revised_usd, actual_usd, reported_on, doc_id,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, fiscal_year, original_usd, revised_usd, actual_usd, reported_on, doc_id)), 256), _load_id
FROM {silver}.disbursement_plan
