INSERT OVERWRITE {silver}.contract_party
SELECT contract_id, party_no, organisation_id, supplier_name, supplier_country_code, share_usd, is_individual,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(contract_id, party_no, organisation_id, supplier_name, supplier_country_code, share_usd, is_individual)), 256), _load_id
FROM (
SELECT contract_id, row_number() OVER (PARTITION BY contract_id ORDER BY amount_usd DESC NULLS LAST, source_row_key) AS party_no,
    CASE WHEN is_individual THEN NULL WHEN supplier_id IS NOT NULL THEN concat('S', supplier_id)
      ELSE concat('N', substr(sha2(concat(upper(supplier_name), '|', coalesce(supplier_country, '')), 256), 1, 16)) END AS organisation_id, supplier_name, supplier_country AS supplier_country_code, amount_usd AS share_usd, is_individual, _source, _source_ref, _ingested_at, _load_id
  FROM {silver}.award_obs WHERE contract_number IS NOT NULL
)
