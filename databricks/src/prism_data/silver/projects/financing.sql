MERGE INTO {silver}.financing AS t
USING (
  SELECT financing_id, project_id, number_as_written, financier, borrower, status, principal_usd, disbursed_usd, balance_as_of, undisbursed_usd, cancelled_usd, approval_date, effective_date, closing_date, last_disbursement_date,
         _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP) AS _as_of,
         first_seen AS _public_from, true AS _public_from_estimated, 'public' AS _classification,
         sha2(to_json(struct(financing_id, project_id, number_as_written, financier, borrower, status, principal_usd, disbursed_usd, balance_as_of, undisbursed_usd, cancelled_usd, approval_date, effective_date, closing_date, last_disbursement_date)), 256) AS _row_hash, _load_id
  FROM (
    SELECT *, row_number() OVER (PARTITION BY financing_id ORDER BY _ingested_at DESC, _source_ref) AS pick
    FROM (
      SELECT coalesce(get_json_object(body, '$.loan_number'), get_json_object(body, '$.credit_number')) AS financing_id,
        nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id,
        coalesce(get_json_object(body, '$.loan_number'), get_json_object(body, '$.credit_number')) AS number_as_written,
        CASE WHEN get_json_object(body, '$.credit_number') IS NOT NULL THEN 'IDA' ELSE 'IBRD' END AS financier,
        nullif(trim(get_json_object(body, '$.borrower')), '') AS borrower,
        coalesce(nullif(trim(get_json_object(body, '$.loan_status')), ''), nullif(trim(get_json_object(body, '$.credit_status')), '')) AS status,
        try_cast(coalesce(get_json_object(body, '$.original_principal_amount'), get_json_object(body, '$.original_principal_amount_us_')) AS DECIMAL(20,2)) AS principal_usd,
        try_cast(coalesce(get_json_object(body, '$.disbursed_amount'), get_json_object(body, '$.disbursed_amount_us_')) AS DECIMAL(20,2)) AS disbursed_usd,
        nullif(to_date(try_to_timestamp(get_json_object(body, '$.end_of_period'), 'dd-MMM-yyyy')), DATE'1900-01-01') AS balance_as_of,
        try_cast(coalesce(get_json_object(body, '$.undisbursed_amount'), get_json_object(body, '$.undisbursed_amount_us_')) AS DECIMAL(20,2)) AS undisbursed_usd,
        try_cast(coalesce(get_json_object(body, '$.cancelled_amount'), get_json_object(body, '$.cancelled_amount_us_')) AS DECIMAL(20,2)) AS cancelled_usd,
        nullif(to_date(try_to_timestamp(get_json_object(body, '$.board_approval_date'), 'dd-MMM-yyyy')), DATE'1900-01-01') AS approval_date,
        nullif(to_date(try_to_timestamp(get_json_object(body, '$.effective_date_most_recent'), 'dd-MMM-yyyy')), DATE'1900-01-01') AS effective_date,
        nullif(to_date(try_to_timestamp(get_json_object(body, '$.closed_date_most_recent'), 'dd-MMM-yyyy')), DATE'1900-01-01') AS closing_date,
        nullif(to_date(try_to_timestamp(get_json_object(body, '$.last_disbursement_date'), 'dd-MMM-yyyy')), DATE'1900-01-01') AS last_disbursement_date,
        _source, _source_ref, _ingested_at, first_seen, _load_id
      FROM (SELECT * FROM (
    SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn,
           min(_ingested_at) OVER (PARTITION BY _source, _source_ref) AS first_seen
    FROM {bronze}.finances_one__loans) WHERE rn = 1)
      WHERE get_json_object(body, '$.project_id') IN (SELECT project_id FROM {silver}.project)
    )
    WHERE financing_id IS NOT NULL
  )
  WHERE pick = 1
) AS s
ON t.financing_id = s.financing_id
WHEN MATCHED AND t._row_hash <> s._row_hash THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
