INSERT OVERWRITE {gold}.project_team
SELECT project_id, member_no, name, email, role,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, member_no, name, email, role)), 256), _load_id
FROM (
SELECT project_id, member_no, name, email, role, _source, _source_ref, _ingested_at, _load_id FROM {silver}.project_team
)
