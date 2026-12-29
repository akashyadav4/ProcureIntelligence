INSERT OVERWRITE {gold}.loan_balance
SELECT financing_id, project_id, period_end, status, disbursed_usd, undisbursed_usd,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(financing_id, project_id, period_end, status, disbursed_usd, undisbursed_usd)), 256), _load_id
FROM {silver}.loan_balance
