INSERT OVERWRITE {gold}.plan_activity
SELECT project_id, activity_ref, package_id, doc_id, plan_date, description, category, component, review_type, method, market_approach, estimated_usd, actual_usd, status, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, activity_ref, package_id, doc_id, plan_date, description, category, component, review_type, method, market_approach, estimated_usd, actual_usd, status, pdf_page)), 256), _load_id
FROM {silver}.plan_activity
