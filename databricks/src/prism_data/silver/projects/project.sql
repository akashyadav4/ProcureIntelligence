MERGE INTO {silver}.project AS t
USING (
  SELECT project_id, name, country_code, status, approval_date, closing_date, effective_date, lending_instrument, commitment_usd, development_objective, implementing_agency, borrower, environmental_category, environmental_social_risk, disclosed_on, source_updated_on, is_placeholder,
         _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP) AS _as_of,
         first_seen AS _public_from, true AS _public_from_estimated, 'public' AS _classification,
         sha2(to_json(struct(project_id, name, country_code, status, approval_date, closing_date, effective_date, lending_instrument, commitment_usd, development_objective, implementing_agency, borrower, environmental_category, environmental_social_risk, disclosed_on, source_updated_on, is_placeholder)), 256) AS _row_hash, _load_id
  FROM (
    SELECT *, row_number() OVER (PARTITION BY project_id ORDER BY _ingested_at DESC, _source_ref) AS pick
    FROM (
      SELECT nullif(trim(get_json_object(body, '$.id')), '') AS project_id,
        nullif(trim(get_json_object(body, '$.project_name')), '') AS name,
        get_json_object(body, '$.countrycode[0]') AS country_code,
        nullif(trim(get_json_object(body, '$.status')), '') AS status,
        try_cast(substr(get_json_object(body, '$.boardapprovaldate'), 1, 10) AS DATE) AS approval_date,
        coalesce(try_cast(substr(get_json_object(body, '$.closingdate'), 1, 10) AS DATE), to_date(try_to_timestamp(get_json_object(body, '$.closingdate'), 'M/d/yyyy h:mm:ss a'))) AS closing_date,
        CAST(NULL AS DATE) AS effective_date,
        nullif(trim(get_json_object(body, '$.lendinginstr')), '') AS lending_instrument,
        try_cast(replace(get_json_object(body, '$.totalamt'), ',', '') AS DECIMAL(20,2)) AS commitment_usd,
        nullif(trim(get_json_object(body, '$.pdo')), '') AS development_objective,
        nullif(trim(get_json_object(body, '$.impagency')), '') AS implementing_agency,
        nullif(trim(get_json_object(body, '$.borrower')), '') AS borrower,
        nullif(trim(get_json_object(body, '$.envassesmentcategorycode')), '') AS environmental_category,
        nullif(trim(get_json_object(body, '$.esrc_ovrl_risk_rate')), '') AS environmental_social_risk,
        try_cast(substr(get_json_object(body, '$.public_disclosure_date'), 1, 10) AS DATE) AS disclosed_on,
        try_cast(substr(get_json_object(body, '$.proj_last_upd_date'), 1, 10) AS DATE) AS source_updated_on,
        false AS is_placeholder,
        _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.projects_api__projects) WHERE rn = 1)
    )
    WHERE project_id IS NOT NULL
  )
  WHERE pick = 1
) AS s
ON t.project_id = s.project_id
WHEN MATCHED AND t._row_hash <> s._row_hash THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
