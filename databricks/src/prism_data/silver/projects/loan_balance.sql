INSERT OVERWRITE {silver}.loan_balance
SELECT financing_id, project_id, period_end, status, disbursed_usd, undisbursed_usd,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(financing_id, project_id, period_end, status, disbursed_usd, undisbursed_usd)), 256), _load_id
FROM (
SELECT nullif(trim(get_json_object(body, '$.credit_number')), '') AS financing_id, nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id,
    to_date(try_to_timestamp(get_json_object(body, '$.end_of_period'), 'dd-MMM-yyyy')) AS period_end, nullif(trim(get_json_object(body, '$.credit_status')), '') AS status,
    try_cast(get_json_object(body, '$.disbursed_amount_us_') AS DOUBLE) AS disbursed_usd, try_cast(get_json_object(body, '$.undisbursed_amount_us_') AS DOUBLE) AS undisbursed_usd,
    _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.finances_one__loan_history) WHERE rn = 1)
)
