SELECT 'document: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.document GROUP BY doc_id HAVING count(*) > 1
)
UNION ALL
SELECT 'plan_activity: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_activity GROUP BY project_id, activity_ref HAVING count(*) > 1
)
UNION ALL
SELECT 'plan_milestone: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_milestone GROUP BY project_id, activity_ref, milestone HAVING count(*) > 1
)
UNION ALL
SELECT 'result_indicator: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.result_indicator GROUP BY project_id, report_no, indicator_no HAVING count(*) > 1
)
UNION ALL
SELECT 'project_rating: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_rating GROUP BY project_id, report_no, rating HAVING count(*) > 1
)
UNION ALL
SELECT 'project_change: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_change GROUP BY project_id, change_type, changed_on HAVING count(*) > 1
)
UNION ALL
SELECT 'disbursement_plan: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.disbursement_plan GROUP BY project_id, fiscal_year HAVING count(*) > 1
)
UNION ALL
SELECT 'loan_balance: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.loan_balance GROUP BY financing_id, period_end HAVING count(*) > 1
)
UNION ALL
SELECT 'site_progress: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.site_progress GROUP BY project_id, fact_no HAVING count(*) > 1
)
UNION ALL
SELECT 'plan_activity.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_activity x LEFT ANTI JOIN {silver}.document y ON x.doc_id = y.doc_id
)
UNION ALL
SELECT 'plan_milestone.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_milestone x LEFT ANTI JOIN {silver}.document y ON x.doc_id = y.doc_id
)
UNION ALL
SELECT 'result_indicator.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.result_indicator x LEFT ANTI JOIN {silver}.document y ON x.doc_id = y.doc_id
)
UNION ALL
SELECT 'project_rating.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_rating x LEFT ANTI JOIN {silver}.document y ON x.doc_id = y.doc_id
)
UNION ALL
SELECT 'project_change.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_change x LEFT ANTI JOIN {silver}.document y ON x.doc_id = y.doc_id
)
UNION ALL
SELECT 'disbursement_plan.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.disbursement_plan x LEFT ANTI JOIN {silver}.document y ON x.doc_id = y.doc_id
)
UNION ALL
SELECT 'site_progress.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.site_progress x LEFT ANTI JOIN {silver}.document y ON x.doc_id = y.doc_id
)
UNION ALL
SELECT 'site_progress.place is a known location' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.site_progress WHERE place IS NOT NULL AND location_id IS NULL
)
UNION ALL
SELECT 'plan_activity without a matching package' AS check_name, 'warning' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_activity WHERE package_id IS NULL
)
UNION ALL
SELECT 'plan_milestone: actual date after the plan was published' AS check_name, 'warning' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_milestone WHERE actual_on > plan_date
)
