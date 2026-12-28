-- the newest plan line of each activity; an activity that a newer plan leaves out stays
INSERT OVERWRITE {gold}.plan_activity
SELECT project_id, activity_ref, package_id, doc_id, plan_date, description, category, component, review_type, method, market_approach, estimated_usd, actual_usd, status, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, activity_ref, package_id, doc_id, plan_date, description, category, component, review_type, method, market_approach, estimated_usd, actual_usd, status, pdf_page)), 256), _load_id
FROM (SELECT * FROM (
  SELECT *, row_number() OVER (PARTITION BY project_id, activity_ref ORDER BY plan_date DESC, doc_id DESC,
    CASE WHEN status IN ('Canceled', 'Terminated') THEN 1 ELSE 0 END, line_no DESC) AS newest
  FROM {silver}.plan_activity_obs WHERE activity_ref IS NOT NULL
) WHERE newest = 1)
