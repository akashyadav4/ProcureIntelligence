INSERT OVERWRITE {gold}.contract_view
SELECT contract_id, project_id, package_id, description, category, method_code, signed_on, amount_usd, organisation_id, supplier_name, supplier_country_code, supplier_count, is_individual,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(contract_id, project_id, package_id, description, category, method_code, signed_on, amount_usd, organisation_id, supplier_name, supplier_country_code, supplier_count, is_individual)), 256), _load_id
FROM (
SELECT c.contract_id, c.project_id, l.package_id, c.description, c.category, c.method_code, c.signed_on,
    CAST(c.amount_usd AS DOUBLE) AS amount_usd, s.organisation_id, s.supplier_name, s.supplier_country_code,
    s.supplier_count, s.is_individual, c._source, c._source_ref, c._ingested_at, c._load_id
  FROM {silver}.contract c
  LEFT JOIN {silver}.contract_package_link l ON l.contract_id = c.contract_id
  LEFT JOIN (SELECT contract_id, max_by(organisation_id, -party_no) AS organisation_id, max_by(supplier_name, -party_no) AS supplier_name,
               max_by(supplier_country_code, -party_no) AS supplier_country_code, CAST(count(*) AS INT) AS supplier_count,
               bool_or(is_individual) AS is_individual
             FROM {silver}.contract_party GROUP BY contract_id) s ON s.contract_id = c.contract_id
)
