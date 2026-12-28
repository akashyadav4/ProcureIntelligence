INSERT OVERWRITE {silver}.plan_milestone
SELECT project_id, activity_ref, package_id, milestone, sequence, planned_on, actual_on, doc_id, plan_date, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, activity_ref, package_id, milestone, sequence, planned_on, actual_on, doc_id, plan_date, pdf_page)), 256), _load_id
FROM (
SELECT a.*, p.package_id FROM (
  SELECT s.*, m.milestone, m.sequence, m.planned_on, m.actual_on FROM (
  SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, nullif(trim(get_json_object(body, '$.activity_ref')), '') AS activity_ref, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id, try_cast(get_json_object(body, '$.plan_date') AS DATE) AS plan_date, try_cast(get_json_object(body, '$.pdf_page') AS INT) AS pdf_page,
    from_json(get_json_object(body, '$.milestones'), 'array<struct<milestone:string,sequence:int,planned_on:date,actual_on:date>>') AS steps,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'plan_activity'
  ) s LATERAL VIEW explode(s.steps) x AS m
) a LEFT JOIN {silver}.plan_activity p ON p.project_id = a.project_id AND p.activity_ref = a.activity_ref
)
