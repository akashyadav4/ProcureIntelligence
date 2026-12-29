INSERT OVERWRITE {gold}.result_indicator
SELECT project_id, report_no, reported_on, indicator_no, level, component, name, unit, baseline, baseline_on, actual, actual_on, target, target_on, comment, doc_id, pdf_page,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, report_no, reported_on, indicator_no, level, component, name, unit, baseline, baseline_on, actual, actual_on, target, target_on, comment, doc_id, pdf_page)), 256), _load_id
FROM {silver}.result_indicator
