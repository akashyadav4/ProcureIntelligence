INSERT OVERWRITE {silver}.plan_activity_obs
SELECT project_id, doc_id, line_no, activity_ref, package_id, plan_date, description, category, component, review_type, method, market_approach, estimated_usd, actual_usd, status, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, doc_id, line_no, activity_ref, package_id, plan_date, description, category, component, review_type, method, market_approach, estimated_usd, actual_usd, status, pdf_page)), 256), _load_id
FROM (
-- a package is found by its reference as written, else by the reference without regard to separators
SELECT * FROM (
  SELECT a.*, p.package_id, row_number() OVER (PARTITION BY a.project_id, a.doc_id, a.line_no
    ORDER BY CASE WHEN p.reference = a.activity_ref THEN 0 ELSE 1 END, p.package_id) AS choice
  FROM (
  SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id,
    try_cast(element_at(split(_source_ref, ':'), -1) AS INT) AS line_no, nullif(trim(get_json_object(body, '$.activity_ref')), '') AS activity_ref, try_cast(get_json_object(body, '$.plan_date') AS DATE) AS plan_date, nullif(trim(get_json_object(body, '$.description')), '') AS description, nullif(trim(get_json_object(body, '$.category')), '') AS category, nullif(trim(get_json_object(body, '$.component')), '') AS component, nullif(trim(get_json_object(body, '$.review_type')), '') AS review_type, nullif(trim(get_json_object(body, '$.method')), '') AS method, nullif(trim(get_json_object(body, '$.market_approach')), '') AS market_approach, try_cast(get_json_object(body, '$.estimated_usd') AS DOUBLE) AS estimated_usd, try_cast(get_json_object(body, '$.actual_usd') AS DOUBLE) AS actual_usd, nullif(trim(get_json_object(body, '$.status')), '') AS status, try_cast(get_json_object(body, '$.pdf_page') AS INT) AS pdf_page,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'plan_activity'
) a LEFT JOIN {silver}.package p ON p.project_id = a.project_id
    AND regexp_replace(regexp_replace(upper(p.reference), '[^A-Z0-9]+', '-'), '-$', '') = regexp_replace(regexp_replace(upper(a.activity_ref), '[^A-Z0-9]+', '-'), '-$', '')
) WHERE choice = 1
)
