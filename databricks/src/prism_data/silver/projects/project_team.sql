INSERT OVERWRITE {silver}.project_team
SELECT project_id, member_no, name, email, role,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, member_no, name, email, role)), 256), _load_id
FROM (
SELECT nullif(trim(get_json_object(body, '$.id')), '') AS project_id, pos + 1 AS member_no, m.name AS name, lower(m.email) AS email, 'team_lead' AS role, _source, _source_ref, _ingested_at, _load_id
  FROM (SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY _source, _source_ref ORDER BY _ingested_at DESC, content_hash) AS rn
      FROM {bronze}.projects_api__projects) WHERE rn = 1)
  LATERAL VIEW posexplode(from_json(get_json_object(body, '$.team_leads'), 'array<struct<name:string,email:string>>')) x AS pos, m
)
