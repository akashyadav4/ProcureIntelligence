INSERT OVERWRITE {silver}.project_change
SELECT project_id, change_type, changed_on, description, new_closing_date, doc_id,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, change_type, changed_on, description, new_closing_date, doc_id)), 256), _load_id
FROM (
SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY project_id, change_type, changed_on ORDER BY reported_on) AS first_report FROM (
  SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, nullif(trim(get_json_object(body, '$.change_type')), '') AS change_type, try_cast(get_json_object(body, '$.changed_on') AS DATE) AS changed_on,
    nullif(trim(get_json_object(body, '$.description')), '') AS description, CAST(NULL AS DATE) AS new_closing_date, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id,
    try_cast(get_json_object(body, '$.reported_on') AS DATE) AS reported_on, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'project_change'
  UNION ALL
  SELECT project_id, 'closing_date', reported_on, concat('Closing date moved from ', before, ' to ', revised_on), revised_on, doc_id, reported_on,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT *, lag(revised_on) OVER (PARTITION BY project_id ORDER BY report_no) AS before FROM (
    SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, try_cast(get_json_object(body, '$.report_no') AS INT) AS report_no, try_cast(get_json_object(body, '$.revised_on') AS DATE) AS revised_on,
      try_cast(get_json_object(body, '$.reported_on') AS DATE) AS reported_on, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id, _source, _source_ref, _ingested_at, _load_id
    FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'closing_date'))
  WHERE before <> revised_on
)) WHERE first_report = 1
)
