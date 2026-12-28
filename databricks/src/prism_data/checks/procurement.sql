SELECT 'project_team: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_team GROUP BY project_id, member_no HAVING count(*) > 1
)
UNION ALL
SELECT 'theme: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.theme GROUP BY theme_id HAVING count(*) > 1
)
UNION ALL
SELECT 'project_theme: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_theme GROUP BY project_id, theme_id HAVING count(*) > 1
)
UNION ALL
SELECT 'notice: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.notice GROUP BY notice_id HAVING count(*) > 1
)
UNION ALL
SELECT 'notice_obs: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.notice_obs GROUP BY notice_id, notice_version HAVING count(*) > 1
)
UNION ALL
SELECT 'award_obs: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.award_obs GROUP BY dataset, source_row_key, as_of HAVING count(*) > 1
)
UNION ALL
SELECT 'contract: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.contract GROUP BY contract_id HAVING count(*) > 1
)
UNION ALL
SELECT 'contract_party: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.contract_party GROUP BY contract_id, party_no HAVING count(*) > 1
)
UNION ALL
SELECT 'organisation: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.organisation GROUP BY organisation_id HAVING count(*) > 1
)
UNION ALL
SELECT 'package: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.package GROUP BY package_id HAVING count(*) > 1
)
UNION ALL
SELECT 'notice_package_link: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.notice_package_link GROUP BY notice_id, package_id HAVING count(*) > 1
)
UNION ALL
SELECT 'contract_package_link: key is unique' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.contract_package_link GROUP BY contract_id, package_id HAVING count(*) > 1
)
UNION ALL
SELECT 'notice_package_link.package_id exists in package' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.notice_package_link x LEFT ANTI JOIN {silver}.package y ON x.package_id = y.package_id
)
UNION ALL
SELECT 'contract_package_link.package_id exists in package' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.contract_package_link x LEFT ANTI JOIN {silver}.package y ON x.package_id = y.package_id
)
UNION ALL
SELECT 'contract_party.contract_id exists in contract' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.contract_party x LEFT ANTI JOIN {silver}.contract y ON x.contract_id = y.contract_id
)
UNION ALL
SELECT 'project_theme.theme_id exists in theme' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.project_theme x LEFT ANTI JOIN {silver}.theme y ON x.theme_id = y.theme_id
)
UNION ALL
SELECT 'contract.amount_usd equals the sum of its suppliers' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.contract c JOIN (SELECT contract_id, sum(share_usd) AS s FROM {silver}.contract_party GROUP BY contract_id) p ON p.contract_id = c.contract_id WHERE NOT (c.amount_usd <=> p.s)
)
UNION ALL
SELECT 'individual names are never stored' AS check_name, 'error' AS severity, count(*) AS failures FROM (
  SELECT 1 FROM {silver}.contract_party WHERE is_individual AND supplier_name IS NOT NULL
)
