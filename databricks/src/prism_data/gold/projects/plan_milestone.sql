INSERT OVERWRITE {gold}.plan_milestone
SELECT project_id, activity_ref, package_id, milestone, sequence, planned_on, actual_on, doc_id, plan_date, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, activity_ref, package_id, milestone, sequence, planned_on, actual_on, doc_id, plan_date, pdf_page)), 256), _load_id
FROM (
  SELECT m.*, a.activity_ref, a.package_id, a.plan_date, a.pdf_page FROM {silver}.plan_milestone_obs m
  JOIN (SELECT * FROM (
  SELECT *, row_number() OVER (PARTITION BY project_id, activity_ref ORDER BY plan_date DESC, doc_id DESC,
    CASE WHEN status IN ('Canceled', 'Terminated') THEN 1 ELSE 0 END, line_no DESC) AS newest
  FROM {silver}.plan_activity_obs WHERE activity_ref IS NOT NULL
) WHERE newest = 1) a ON a.project_id = m.project_id AND a.doc_id = m.doc_id AND a.line_no = m.line_no
)
