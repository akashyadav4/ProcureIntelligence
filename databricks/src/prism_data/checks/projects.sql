SELECT 'country: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.country GROUP BY country_code HAVING count(*) > 1
)
UNION ALL
SELECT 'project: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project GROUP BY project_id HAVING count(*) > 1
)
UNION ALL
SELECT 'sector: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.sector GROUP BY sector_code HAVING count(*) > 1
)
UNION ALL
SELECT 'project_sector: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_sector GROUP BY project_id, sector_code HAVING count(*) > 1
)
UNION ALL
SELECT 'financing: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.financing GROUP BY financing_id HAVING count(*) > 1
)
UNION ALL
SELECT 'location: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.location GROUP BY location_id HAVING count(*) > 1
)
UNION ALL
SELECT 'project_location: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_location GROUP BY project_id, location_id HAVING count(*) > 1
)
UNION ALL
SELECT 'source_load: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {ops}.source_load GROUP BY load_id HAVING count(*) > 1
)
UNION ALL
SELECT 'project.country_code exists in country' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project c LEFT ANTI JOIN {silver}.country p ON c.country_code = p.country_code WHERE c.country_code IS NOT NULL
)
UNION ALL
SELECT 'project_sector.project_id exists in project' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_sector c LEFT ANTI JOIN {silver}.project p ON c.project_id = p.project_id WHERE c.project_id IS NOT NULL
)
UNION ALL
SELECT 'project_sector.sector_code exists in sector' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_sector c LEFT ANTI JOIN {silver}.sector p ON c.sector_code = p.sector_code WHERE c.sector_code IS NOT NULL
)
UNION ALL
SELECT 'financing.project_id exists in project' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.financing c LEFT ANTI JOIN {silver}.project p ON c.project_id = p.project_id WHERE c.project_id IS NOT NULL
)
UNION ALL
SELECT 'location.country_code exists in country' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.location c LEFT ANTI JOIN {silver}.country p ON c.country_code = p.country_code WHERE c.country_code IS NOT NULL
)
UNION ALL
SELECT 'project_location.project_id exists in project' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_location c LEFT ANTI JOIN {silver}.project p ON c.project_id = p.project_id WHERE c.project_id IS NOT NULL
)
UNION ALL
SELECT 'project_location.location_id exists in location' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_location c LEFT ANTI JOIN {silver}.location p ON c.location_id = p.location_id WHERE c.location_id IS NOT NULL
)
UNION ALL
SELECT 'country.kind is an allowed value' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.country WHERE kind NOT IN ('country', 'region', 'former_state', 'other')
)
UNION ALL
SELECT 'project.status is an allowed value' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project WHERE status NOT IN ('Pipeline', 'Active', 'Closed', 'Dropped')
)
UNION ALL
SELECT 'project.environmental_category is an allowed value' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project WHERE environmental_category NOT IN ('A', 'B', 'C', 'D', 'F', 'H', 'U')
)
UNION ALL
SELECT 'project.environmental_social_risk is an allowed value' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project WHERE environmental_social_risk NOT IN ('Low', 'Moderate', 'Substantial', 'High')
)
UNION ALL
SELECT 'financing.financier is an allowed value' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.financing WHERE financier NOT IN ('IDA', 'IBRD', 'TF', 'COFN')
)
UNION ALL
SELECT 'financing.status is an allowed value' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.financing WHERE status NOT IN ('Approved', 'Signed', 'Effective', 'Disbursing', 'Disbursing&Repaying', 'Fully Disbursed', 'Repaying', 'Fully Repaid', 'Fully Cancelled', 'Fully Transferred', 'Terminated')
)
UNION ALL
SELECT 'project_sector.share_percent is 0 to 100' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_sector WHERE share_percent < 0 OR share_percent > 100
)
UNION ALL
SELECT 'location coordinates are in range' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.location WHERE latitude NOT BETWEEN -90 AND 90 OR longitude NOT BETWEEN -180 AND 180
)
UNION ALL
SELECT 'project sector shares add up to 100' AS check_name, 'warning' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_sector GROUP BY project_id HAVING sum(share_percent) <> 100
)
UNION ALL
SELECT 'loans in bronze without a loaded project' AS check_name, 'warning' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {bronze}.finances_one__loans WHERE get_json_object(body, '$.project_id') NOT IN (SELECT project_id FROM {silver}.project)
)
UNION ALL
SELECT 'project_profile: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {gold}.project_profile GROUP BY project_id HAVING count(*) > 1
)
UNION ALL
SELECT 'project_profile has every project' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project c LEFT ANTI JOIN {gold}.project_profile p ON c.project_id = p.project_id
)
