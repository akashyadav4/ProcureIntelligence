INSERT OVERWRITE {silver}.notice_package_link
SELECT notice_id, package_id, method, score, status,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(notice_id, package_id, method, score, status)), 256), _load_id
FROM (
SELECT notice_id, concat(project_id, '/', CASE WHEN upper(trim(reference)) IN ('', 'N/A', 'NA', '0', '-', '.') THEN NULL ELSE upper(trim(reference)) END) AS package_id, 'exact_reference' AS method, CAST(0.9 AS DECIMAL(4,3)) AS score,
    'suggested' AS status, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT *, row_number() OVER (PARTITION BY notice_id ORDER BY _ingested_at DESC, _source_ref) AS pick FROM (SELECT o.notice_id, n.project_id, o.bid_reference AS reference, o._source, o._source_ref, o._ingested_at, o._load_id FROM {silver}.notice_obs o JOIN {silver}.notice n ON n.notice_id = o.notice_id))
  WHERE pick = 1 AND CASE WHEN upper(trim(reference)) IN ('', 'N/A', 'NA', '0', '-', '.') THEN NULL ELSE upper(trim(reference)) END IS NOT NULL AND project_id IS NOT NULL
)
