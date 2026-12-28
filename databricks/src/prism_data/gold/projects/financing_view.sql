INSERT OVERWRITE {gold}.financing_view
SELECT financing_id, project_id, financier, status, principal_usd, disbursed_usd, undisbursed_usd, balance_as_of,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(financing_id, project_id, financier, status, principal_usd, disbursed_usd, undisbursed_usd, balance_as_of)), 256), _load_id
FROM (
SELECT financing_id, project_id, financier, status, CAST(principal_usd AS DOUBLE) AS principal_usd,
    CAST(disbursed_usd AS DOUBLE) AS disbursed_usd, CAST(undisbursed_usd AS DOUBLE) AS undisbursed_usd, balance_as_of, _source, _source_ref, _ingested_at, _load_id
  FROM {silver}.financing
)
