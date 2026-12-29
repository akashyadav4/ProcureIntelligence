-- a report published twice counts once, as last published
INSERT OVERWRITE {silver}.result_indicator
SELECT project_id, report_no, reported_on, indicator_no, level, component, name, unit, baseline, baseline_on, actual, actual_on, target, target_on, comment, doc_id, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, report_no, reported_on, indicator_no, level, component, name, unit, baseline, baseline_on, actual, actual_on, target, target_on, comment, doc_id, pdf_page)), 256), _load_id
FROM (
SELECT * FROM (SELECT *, dense_rank() OVER (PARTITION BY project_id, report_no ORDER BY reported_on DESC, doc_id DESC) AS place_in_line FROM (
SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, try_cast(get_json_object(body, '$.report_no') AS INT) AS report_no, try_cast(get_json_object(body, '$.reported_on') AS DATE) AS reported_on, try_cast(get_json_object(body, '$.indicator_no') AS INT) AS indicator_no, nullif(trim(get_json_object(body, '$.level')), '') AS level, nullif(trim(get_json_object(body, '$.component')), '') AS component, nullif(trim(get_json_object(body, '$.name')), '') AS name, nullif(trim(get_json_object(body, '$.unit')), '') AS unit, try_cast(get_json_object(body, '$.baseline') AS DOUBLE) AS baseline, nullif(trim(get_json_object(body, '$.baseline_on')), '') AS baseline_on, try_cast(get_json_object(body, '$.actual') AS DOUBLE) AS actual, nullif(trim(get_json_object(body, '$.actual_on')), '') AS actual_on, try_cast(get_json_object(body, '$.target') AS DOUBLE) AS target, nullif(trim(get_json_object(body, '$.target_on')), '') AS target_on, nullif(trim(get_json_object(body, '$.comment')), '') AS comment, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id, try_cast(get_json_object(body, '$.pdf_page') AS INT) AS pdf_page,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'result_indicator'
) WHERE report_no IS NOT NULL) WHERE place_in_line = 1
)
