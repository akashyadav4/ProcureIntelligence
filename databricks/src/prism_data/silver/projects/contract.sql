INSERT OVERWRITE {silver}.contract
SELECT contract_id, project_id, country_code, description, category, method_code, review_type, signed_on, global_practice, fiscal_year, amount_usd, amount_status, origin, match_status, reference,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(contract_id, project_id, country_code, description, category, method_code, review_type, signed_on, global_practice, fiscal_year, amount_usd, amount_status, origin, match_status, reference)), 256), _load_id
FROM (
SELECT contract_id, max(project_id) AS project_id, max(borrower_country) AS country_code, max(description) AS description,
    max(category) AS category, max(CASE method WHEN 'Request for Bids' THEN 'RFB' WHEN 'Request for Quotations' THEN 'RFQ' WHEN 'Request for Proposals' THEN 'RFP'
      WHEN 'Quality And Cost-Based Selection' THEN 'QCBS' WHEN 'Least Cost Selection' THEN 'LCS' WHEN 'Direct Selection' THEN 'DIR'
      WHEN 'Individual Consultant Selection' THEN 'INDV' WHEN 'Consultant Qualification Selection' THEN 'CQS'
      WHEN 'Quality Based Selection' THEN 'QBS' ELSE method END) AS method_code, max(review_type) AS review_type, max(signed_on) AS signed_on,
    max(global_practice) AS global_practice, max(fiscal_year) AS fiscal_year, sum(amount_usd) AS amount_usd,
    CASE WHEN sum(amount_usd) IS NULL THEN 'missing' WHEN sum(amount_usd) = 0 THEN 'zero' WHEN sum(amount_usd) < 0 THEN 'negative' ELSE 'present' END AS amount_status,
    'award_dataset' AS origin, 'confirmed' AS match_status, max(reference) AS reference,
    max(_source) AS _source, max(_source_ref) AS _source_ref, max(_ingested_at) AS _ingested_at, max(_load_id) AS _load_id
  FROM {silver}.award_obs WHERE contract_number IS NOT NULL GROUP BY contract_id
)
