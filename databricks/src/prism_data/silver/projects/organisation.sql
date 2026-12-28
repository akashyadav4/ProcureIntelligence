INSERT OVERWRITE {silver}.organisation
SELECT organisation_id, name, kind, country_code,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(organisation_id, name, kind, country_code)), 256), _load_id
FROM (
SELECT organisation_id, max(supplier_name) AS name,
    CASE WHEN upper(max(supplier_name)) RLIKE '(JOINT VENTURE|\\bJV\\b)' THEN 'joint_venture' ELSE 'firm' END AS kind,
    max(supplier_country_code) AS country_code,
    max(_source) AS _source, max(_source_ref) AS _source_ref, max(_ingested_at) AS _ingested_at, max(_load_id) AS _load_id
  FROM {silver}.contract_party WHERE organisation_id IS NOT NULL AND supplier_name IS NOT NULL GROUP BY organisation_id
)
