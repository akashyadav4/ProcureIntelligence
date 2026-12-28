INSERT OVERWRITE {silver}.award_obs
SELECT dataset, source_row_key, as_of, contract_number, project_id, reference, description, category, method, review_type, global_practice, fiscal_year, signed_on, borrower_country, supplier_id, supplier_name, supplier_country, amount_usd, contract_id, is_individual,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(dataset, source_row_key, as_of, contract_number, project_id, reference, description, category, method, review_type, global_practice, fiscal_year, signed_on, borrower_country, supplier_id, supplier_name, supplier_country, amount_usd, contract_id, is_individual)), 256), _load_id
FROM (
SELECT 'DS00005' AS dataset, _source_ref AS source_row_key, to_date(try_to_timestamp(nullif(trim(get_json_object(body, '$.as_of_date')), ''), 'dd-MMM-yyyy')) AS as_of,
    nullif(trim(get_json_object(body, '$.wb_contract_number')), '') AS contract_number, nullif(trim(get_json_object(body, '$.project_id')), '') AS project_id, nullif(trim(get_json_object(body, '$.borrower_contract_reference_number')), '') AS reference,
    nullif(trim(get_json_object(body, '$.contract_description')), '') AS description, nullif(trim(get_json_object(body, '$.procurement_category')), '') AS category, nullif(trim(get_json_object(body, '$.procurement_method')), '') AS method,
    nullif(trim(get_json_object(body, '$.review_type')), '') AS review_type, nullif(trim(get_json_object(body, '$.project_global_practice')), '') AS global_practice, try_cast(nullif(trim(get_json_object(body, '$.fiscal_year')), '') AS INT) AS fiscal_year,
    to_date(try_to_timestamp(nullif(trim(get_json_object(body, '$.contract_signing_date')), ''), 'dd-MMM-yyyy')) AS signed_on, nullif(trim(get_json_object(body, '$.borrower_country_code')), '') AS borrower_country, nullif(trim(get_json_object(body, '$.supplier_id')), '') AS supplier_id,
    nullif(trim(get_json_object(body, '$.supplier')), '') AS supplier_name, nullif(trim(get_json_object(body, '$.supplier_country_code')), '') AS supplier_country,
    try_cast(nullif(trim(get_json_object(body, '$.supplier_contract_amount_usd')), '') AS DECIMAL(20,2)) AS amount_usd,
    concat('DS00005:', nullif(trim(get_json_object(body, '$.wb_contract_number')), '')) AS contract_id, coalesce(get_json_object(body, '$.is_individual') = 'true', false) AS is_individual, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.finances_one__contract_awards) WHERE rn = 1)
)
