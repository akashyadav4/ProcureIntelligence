SELECT 'document: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.document GROUP BY project_id, doc_id HAVING count(*) > 1
)
UNION ALL
SELECT 'plan_version: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_version GROUP BY project_id, doc_id HAVING count(*) > 1
)
UNION ALL
SELECT 'plan_activity_obs: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_activity_obs GROUP BY project_id, doc_id, line_no HAVING count(*) > 1
)
UNION ALL
SELECT 'plan_milestone_obs: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_milestone_obs GROUP BY project_id, doc_id, line_no, milestone HAVING count(*) > 1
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
SELECT 'agency_area: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.agency_area GROUP BY country_code, agency HAVING count(*) > 1
)
UNION ALL
SELECT 'gold plan_activity: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {gold}.plan_activity GROUP BY project_id, activity_ref HAVING count(*) > 1
)
UNION ALL
SELECT 'gold plan_milestone: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {gold}.plan_milestone GROUP BY project_id, activity_ref, milestone HAVING count(*) > 1
)
UNION ALL
SELECT 'plan_activity_obs: line number is known' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_activity_obs WHERE line_no IS NULL
)
UNION ALL
SELECT 'plan_version.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_version x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'plan_activity_obs.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_activity_obs x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'plan_milestone_obs.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.plan_milestone_obs x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'result_indicator.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.result_indicator x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'project_rating.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_rating x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'project_change.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_change x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'disbursement_plan.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.disbursement_plan x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'site_progress.doc_id exists in document' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.site_progress x LEFT ANTI JOIN {silver}.document y ON x.project_id = y.project_id AND x.doc_id = y.doc_id
)
UNION ALL
SELECT 'site_progress.place is a known location' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.site_progress WHERE place IS NOT NULL AND location_id IS NULL
)
UNION ALL
SELECT 'plan_activity without a matching package' AS check_name, 'warning' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {gold}.plan_activity WHERE package_id IS NULL
)
UNION ALL
SELECT 'plan_milestone: actual date after the plan was published' AS check_name, 'warning' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {gold}.plan_milestone WHERE actual_on > plan_date
)
UNION ALL
SELECT 'progress report without a number' AS check_name, 'warning' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {bronze}.wds__document_facts WHERE get_json_object(body, '$.kind') IN ('result_indicator', 'project_rating')
    AND get_json_object(body, '$.report_no') IS NULL
)
