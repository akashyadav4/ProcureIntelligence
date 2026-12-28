INSERT OVERWRITE {gold}.project_theme
SELECT project_id, theme_id, name, level, share_percent,
       _source, _source_ref, _ingested_at, CAST(NULL AS TIMESTAMP), _ingested_at, true, 'public',
       sha2(to_json(struct(project_id, theme_id, name, level, share_percent)), 256), _load_id
FROM (
SELECT p.project_id, p.theme_id, t.name, t.level, CAST(p.share_percent AS DOUBLE) AS share_percent,
    p._source, p._source_ref, p._ingested_at, p._load_id
  FROM {silver}.project_theme p JOIN {silver}.theme t ON t.theme_id = p.theme_id
)
