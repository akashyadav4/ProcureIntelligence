INSERT OVERWRITE {silver}.notice_obs
SELECT notice_id, notice_version, notice_type, status, published_on, deadline_on, bid_reference, description, category, method_code, country_code, language,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(notice_id, notice_version, notice_type, status, published_on, deadline_on, bid_reference, description, category, method_code, country_code, language)), 256), _load_id
FROM (
SELECT nullif(trim(get_json_object(body, '$.id')), '') AS notice_id, coalesce(try_cast(nullif(trim(get_json_object(body, '$.notice_version_no')), '') AS INT), 1) AS notice_version,
    nullif(trim(get_json_object(body, '$.notice_type')), '') AS notice_type, nullif(trim(get_json_object(body, '$.notice_status')), '') AS status,
    coalesce(to_date(try_to_timestamp(nullif(trim(get_json_object(body, '$.noticedate')), ''), 'dd-MMM-yyyy')), try_cast(substr(nullif(trim(get_json_object(body, '$.noticedate')), ''), 1, 10) AS DATE)) AS published_on,
    try_cast(substr(nullif(trim(get_json_object(body, '$.submission_deadline_date')), ''), 1, 10) AS DATE) AS deadline_on,
    nullif(trim(get_json_object(body, '$.bid_reference_no')), '') AS bid_reference, nullif(trim(get_json_object(body, '$.bid_description')), '') AS description,
    CASE nullif(trim(get_json_object(body, '$.procurement_group')), '') WHEN 'CW' THEN 'Works' WHEN 'GO' THEN 'Goods' WHEN 'CS' THEN 'Consultant Services' WHEN 'NC' THEN 'Non-consulting Services' END AS category, nullif(trim(get_json_object(body, '$.procurement_method_code')), '') AS method_code,
    nullif(trim(get_json_object(body, '$.project_ctry_code')), '') AS country_code, nullif(trim(get_json_object(body, '$.notice_lang_name')), '') AS language, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.procnotices__notices) WHERE rn = 1)
)
