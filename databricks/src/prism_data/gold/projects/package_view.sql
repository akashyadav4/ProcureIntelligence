INSERT OVERWRITE {gold}.package_view
SELECT package_id, project_id, reference, description, category, method_code, status, first_notice_on, deadline_on, signed_on, notice_count, contract_count, contract_value_usd, url,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(package_id, project_id, reference, description, category, method_code, status, first_notice_on, deadline_on, signed_on, notice_count, contract_count, contract_value_usd, url)), 256), _load_id
FROM (
SELECT p.package_id, p.project_id, p.reference, p.description, p.category, p.method_code, p.status,
    n.first_notice_on, n.deadline_on, c.signed_on, coalesce(n.notice_count, 0) AS notice_count,
    coalesce(c.contract_count, 0) AS contract_count, c.contract_value_usd, n.url,
    p._source, p._source_ref, p._ingested_at, p._load_id
  FROM {silver}.package p
  LEFT JOIN (SELECT l.package_id, min(o.published_on) AS first_notice_on, max(o.deadline_on) AS deadline_on,
               CAST(count(DISTINCT o.notice_id) AS INT) AS notice_count, max_by(n.url, o.published_on) AS url
             FROM {silver}.notice_package_link l JOIN {silver}.notice_obs o ON o.notice_id = l.notice_id
             JOIN {silver}.notice n ON n.notice_id = l.notice_id GROUP BY l.package_id) n ON n.package_id = p.package_id
  LEFT JOIN (SELECT l.package_id, min(c.signed_on) AS signed_on, CAST(count(*) AS INT) AS contract_count,
               CAST(sum(c.amount_usd) AS DOUBLE) AS contract_value_usd
             FROM {silver}.contract_package_link l JOIN {silver}.contract c ON c.contract_id = l.contract_id
             GROUP BY l.package_id) c ON c.package_id = p.package_id
)
