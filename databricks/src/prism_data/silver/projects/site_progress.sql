INSERT OVERWRITE {silver}.site_progress
SELECT project_id, fact_no, activity, agency, place, location_id, status, percent, is_overall, as_of, quote, doc_id, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, fact_no, activity, agency, place, location_id, status, percent, is_overall, as_of, quote, doc_id, pdf_page)), 256), _load_id
FROM (
SELECT f.*, l.location_id FROM (
  SELECT nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, CAST(row_number() OVER (PARTITION BY get_json_object(body, '$.project_id') ORDER BY try_cast(get_json_object(body, '$.fact_no') AS INT), _source_ref) AS INT) AS fact_no, nullif(trim(get_json_object(body, '$.activity')), '') AS activity, nullif(trim(get_json_object(body, '$.agency')), '') AS agency, nullif(trim(get_json_object(body, '$.place')), '') AS place, nullif(trim(get_json_object(body, '$.status')), '') AS status, try_cast(get_json_object(body, '$.percent') AS DOUBLE) AS percent, nullif(trim(get_json_object(body, '$.quote')), '') AS quote, nullif(trim(get_json_object(body, '$.doc_id')), '') AS doc_id, try_cast(get_json_object(body, '$.pdf_page') AS INT) AS pdf_page,
    coalesce(try_cast(get_json_object(body, '$.overall') AS BOOLEAN), false) AS is_overall, coalesce(try_cast(get_json_object(body, '$.as_of') AS DATE), try_cast(get_json_object(body, '$.reported_on') AS DATE)) AS as_of,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.wds__document_facts) WHERE rn = 1)
  WHERE get_json_object(body, '$.kind') = 'site_progress'
) f LEFT JOIN (SELECT p.project_id, l.name, min(l.location_id) AS location_id FROM {silver}.location l
    JOIN {silver}.project_location p ON p.location_id = l.location_id GROUP BY p.project_id, l.name) l
  ON l.project_id = f.project_id AND l.name = f.place
)
