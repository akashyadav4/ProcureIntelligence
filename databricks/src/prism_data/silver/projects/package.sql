INSERT OVERWRITE {silver}.package
WITH refs AS (
  SELECT o.notice_id AS item, 'notice' AS kind, n.project_id, CASE WHEN upper(trim(o.bid_reference)) IN ('', 'N/A', 'NA', '0', '-', '.') THEN NULL ELSE upper(trim(o.bid_reference)) END AS reference, o.description, o.category, o.method_code,
         o.published_on, o.deadline_on, o.notice_type, o.status AS notice_status, CAST(NULL AS DATE) AS signed_on,
         o._source, o._source_ref, o._ingested_at, o._load_id
  FROM {silver}.notice_obs o JOIN {silver}.notice n ON n.notice_id = o.notice_id
  UNION ALL
  SELECT contract_id, 'contract', project_id, CASE WHEN upper(trim(reference)) IN ('', 'N/A', 'NA', '0', '-', '.') THEN NULL ELSE upper(trim(reference)) END, description, category, method_code,
         NULL, NULL, NULL, NULL, signed_on, _source, _source_ref, _ingested_at, _load_id
  FROM {silver}.contract
)
SELECT package_id, project_id, description, category, method_code, review_type, status, framework, reference,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(package_id, project_id, description, category, method_code, review_type, status, framework, reference)), 256), _load_id
FROM (
SELECT concat(project_id, '/', reference) AS package_id, project_id, max(description) AS description, max(category) AS category, max(method_code) AS method_code,
    CAST(NULL AS STRING) AS review_type,
    CASE WHEN count_if(kind = 'contract' OR notice_type = 'Contract Award') > 0 THEN 'awarded'
         WHEN count_if(notice_status = 'Cancelled') > 0 THEN 'cancelled'
         WHEN max(deadline_on) >= current_date() THEN 'open' ELSE 'unknown' END AS status,
    'unknown' AS framework, reference,
    max(_source) AS _source, max(_source_ref) AS _source_ref, max(_ingested_at) AS _ingested_at, max(_load_id) AS _load_id
  FROM refs WHERE reference IS NOT NULL AND project_id IS NOT NULL GROUP BY project_id, reference
)
