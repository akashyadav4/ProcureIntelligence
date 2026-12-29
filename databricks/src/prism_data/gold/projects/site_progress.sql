INSERT OVERWRITE {gold}.site_progress
SELECT project_id, fact_no, activity, agency, place, location_id, status, percent, is_overall, as_of, quote, doc_id, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, fact_no, activity, agency, place, location_id, status, percent, is_overall, as_of, quote, doc_id, pdf_page)), 256), _load_id
FROM {silver}.site_progress
