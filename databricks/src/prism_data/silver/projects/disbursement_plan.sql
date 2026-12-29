-- the whole table of the newest paper: years of two papers do not add up
INSERT OVERWRITE {silver}.disbursement_plan
SELECT project_id, fiscal_year, original_usd, revised_usd, actual_usd, reported_on, doc_id,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, fiscal_year, original_usd, revised_usd, actual_usd, reported_on, doc_id)), 256), _load_id
FROM (
SELECT * FROM (SELECT *, dense_rank() OVER (PARTITION BY project_id ORDER BY reported_on DESC, doc_id DESC) AS place_in_line FROM (
SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, try_cast(get_json_object(body, '$.fiscal_year') AS INT) AS fiscal_year, try_cast(get_json_object(body, '$.original_usd') AS DOUBLE) AS original_usd, try_cast(get_json_object(body, '$.revised_usd') AS DOUBLE) AS revised_usd, try_cast(get_json_object(body, '$.actual_usd') AS DOUBLE) AS actual_usd, try_cast(get_json_object(body, '$.reported_on') AS DATE) AS reported_on, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'disbursement_plan'
) WHERE fiscal_year IS NOT NULL) WHERE place_in_line = 1
)
