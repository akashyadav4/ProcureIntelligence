INSERT OVERWRITE {gold}.plan_milestone
SELECT project_id, activity_ref, package_id, milestone, sequence, planned_on, actual_on, doc_id, plan_date, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, activity_ref, package_id, milestone, sequence, planned_on, actual_on, doc_id, plan_date, pdf_page)), 256), _load_id
FROM {silver}.plan_milestone
