"""Save fetched rows in bronze, once, and record each load."""

import hashlib
import json
import uuid
from pathlib import Path


def text(value) -> str:
    """A value as a SQL string literal."""
    if value is None:
        return "NULL"
    return "'" + str(value).replace("\\", "\\\\").replace("'", "\\'") + "'"


def load_bronze(engine, sources: dict, data: Path) -> None:
    bronze, ops = engine.schema("bronze"), engine.schema("ops")
    for name, source in sources.items():
        file = data / f"{name}.jsonl"
        if not file.exists():
            continue
        rows = [json.loads(line) for line in file.read_text().splitlines() if line.strip()]
        if not rows:
            continue
        load_id = str(uuid.uuid4())
        values = []
        for row in rows:
            body = json.dumps(row["body"], sort_keys=True)
            content_hash = hashlib.sha256(body.encode()).hexdigest()
            values.append(f"({text(row['source'])}, {text(row['source_ref'])}, {text(content_hash)}, {text(body)})")
        table = f"{bronze}.{source['table']}"
        engine.run(
            f"MERGE INTO {table} AS t USING (SELECT * FROM VALUES {', '.join(values)} "
            "AS v(_source, _source_ref, content_hash, body)) AS s "
            "ON t._source = s._source AND t._source_ref = s._source_ref AND t.content_hash = s.content_hash "
            "WHEN NOT MATCHED THEN INSERT (_source, _source_ref, _ingested_at, _load_id, content_hash, body) "
            f"VALUES (s._source, s._source_ref, current_timestamp(), {text(load_id)}, s.content_hash, s.body)"
        )
        checksum = hashlib.sha256(file.read_bytes()).hexdigest()
        retrieved = rows[0]["retrieved_at"]
        engine.run(
            f"INSERT INTO {ops}.source_load (load_id, source, source_url, retrieved_at, checksum, row_count, licence, "
            "_source, _source_ref, _ingested_at, _public_from, _public_from_estimated, _classification, _row_hash, _load_id) "
            f"SELECT {text(load_id)}, {text(name)}, {text(source['url'])}, TIMESTAMP{text(retrieved)}, {text(checksum)}, "
            f"{len(rows)}, {text(source['licence'])}, 'pipeline', {text(name)}, current_timestamp(), current_timestamp(), "
            f"true, 'public', {text(checksum)}, {text(load_id)}"
        )
