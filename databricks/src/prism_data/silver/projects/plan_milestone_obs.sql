INSERT OVERWRITE {silver}.plan_milestone_obs
SELECT project_id, doc_id, line_no, milestone, sequence, planned_on, actual_on,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, doc_id, line_no, milestone, sequence, planned_on, actual_on)), 256), _load_id
FROM (
SELECT a.*, m.milestone, m.sequence, m.planned_on, m.actual_on FROM (
  SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id,
    try_cast(element_at(split(_source_ref, ':'), -1) AS INT) AS line_no,
    from_json(get_json_object(body, '$.milestones'), 'array<struct<milestone:string,sequence:int,planned_on:date,actual_on:date>>') AS steps,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'plan_activity'
) a LATERAL VIEW explode(a.steps) x AS m
)
