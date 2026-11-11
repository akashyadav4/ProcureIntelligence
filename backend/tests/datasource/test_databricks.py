"""The Databricks data source against a simulated workspace: the SQL Statement Execution API answered from the reference
dataset (tests/fixtures/reference/), with Databricks type names and results split into chunks, as the real API does."""
import json
import re
from pathlib import Path

import duckdb
import httpx
import pytest

from procintel import datasource
from procintel.datasource import ChangesNotSupported, DataSourceError, contract
from procintel.datasource.databricks import DatabricksSource, duckdb_type

REFERENCE = Path(__file__).resolve().parents[1] / "fixtures" / "reference"
CHUNK = 100   # rows per result chunk in the simulation

TO_DATABRICKS = {"VARCHAR": "string", "BIGINT": "bigint", "INTEGER": "int", "DOUBLE": "double", "FLOAT": "float",
                 "BOOLEAN": "boolean", "DATE": "date", "TIMESTAMP WITH TIME ZONE": "timestamp",
                 "TIMESTAMP": "timestamp_ntz", "FLOAT[]": "array<float>", "JSON": "variant"}


class FakeWorkspace:
    """Answers the few API calls the source makes; every table of the reference dataset is in prism_dev.gold."""

    def __init__(self):
        self.con = duckdb.connect()
        self.columns: dict[str, list[tuple[str, str]]] = {}
        for f in sorted(REFERENCE.glob("*.parquet")):
            self.con.execute(f'CREATE TABLE "{f.stem}" AS SELECT * FROM read_parquet(?)', [str(f)])
            cols = self.con.execute(f'SELECT column_name, column_type FROM (DESCRIBE "{f.stem}")').fetchall()
            self.columns[f.stem] = [(c, TO_DATABRICKS[t]) for c, t in cols]
        self.chunks: dict[str, list] = {}
        self.statements: list[str] = []

    def result(self, cols, rows):
        first, rest = rows[:CHUNK], rows[CHUNK:]
        link = None
        if rest:
            link = f"/api/2.0/sql/statements/s1/result/chunks/{len(self.chunks)}"
            self.chunks[link] = rest
        return {"statement_id": "s1", "status": {"state": "SUCCEEDED"},
                "manifest": {"schema": {"columns": [{"name": c} for c in cols]}},
                "result": {"data_array": first, "next_chunk_internal_link": link}}

    def handle(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer test-token"
        path = request.url.path
        if path == "/api/2.0/sql/warehouses":
            return httpx.Response(200, json={"warehouses": [{"id": "w1", "state": "RUNNING"}]})
        if path in self.chunks:
            rows = self.chunks.pop(path)
            link = None
            if len(rows) > CHUNK:
                link = path + "x"
                self.chunks[link] = rows[CHUNK:]
            return httpx.Response(200, json={"data_array": rows[:CHUNK], "next_chunk_internal_link": link})
        body = json.loads(request.content)
        sql = body["statement"]
        self.statements.append(sql)
        params = {p["name"]: p["value"] for p in body.get("parameters", [])}
        if "information_schema.columns" in sql:
            assert params == {"schema": "gold"} and "`prism_dev`" in sql
            rows = [[t, c, ty] for t, cols in self.columns.items() for c, ty in cols]
            return httpx.Response(200, json=self.result(["table_name", "column_name", "full_data_type"], rows))
        if "information_schema.tables" in sql:
            return httpx.Response(200, json=self.result(["max"], [["2026-11-01T19:18:03.706Z"]]))
        if "UNION ALL" in sql or "count(*) AS n" in sql:
            names = re.findall(r"SELECT '([^']+)' AS t", sql)
            rows = [[t, str(self.con.execute(f'SELECT count(*) FROM "{t}"').fetchall()[0][0])] for t in names]
            return httpx.Response(200, json=self.result(["t", "n"], rows))
        m = re.fullmatch(r"SELECT \* FROM `prism_dev`\.`gold`\.`([^`]+)`", sql)
        if m:
            t = m.group(1)
            cols = [c for c, _ in self.columns[t]]
            sel = ", ".join(f'CAST("{c}" AS VARCHAR)' for c in cols)   # the API returns every value as text
            rows = [list(r) for r in self.con.execute(f'SELECT {sel} FROM "{t}"').fetchall()]
            return httpx.Response(200, json=self.result(cols, rows))
        return httpx.Response(400, json={"message": f"unexpected statement {sql[:80]}"})


@pytest.fixture
def fake():
    return FakeWorkspace()


@pytest.fixture
def source(fake):
    s = DatabricksSource(host="https://dbc-test.cloud.databricks.com", schema="prism_dev.gold", token="test-token",
                         transport=httpx.MockTransport(fake.handle))
    yield s
    s.close()


def test_type_names_translate_to_duckdb():
    assert duckdb_type("string") == "VARCHAR"
    assert duckdb_type("timestamp") == "TIMESTAMP WITH TIME ZONE"
    assert duckdb_type("TIMESTAMP_NTZ") == "TIMESTAMP"
    assert duckdb_type("decimal(10, 2)") == "DECIMAL(10,2)"
    assert duckdb_type("array<float>") == "FLOAT[]"
    assert duckdb_type("struct<a:int>") == "JSON"
    assert duckdb_type("varchar(20)") == "VARCHAR"


def test_reference_dataset_through_databricks_passes_the_serving_contract(source):
    report = contract.check(source, "v0")
    assert report.ok, [r for r in report.results if r.status == "fail"]
    assert report.counts()["pass"] == 120   # 24 tables x 5 checks (present, columns, key, rows, standard)


def test_large_results_are_read_chunk_by_chunk(source):
    assert source.read("chunk").aggregate("count(*)").fetchall()[0][0] == 379   # four chunks of up to 100 rows


def test_values_keep_their_types(source):
    row = source.read("chunk_vec").aggregate("min(dim), len(first(vec))").fetchall()[0]
    assert row == (256, 256)


def test_as_of_from_the_catalog(source):
    assert source.as_of().isoformat() == "2026-11-01T19:18:03.706000+00:00"


def test_unknown_table_and_changes_are_refused(source):
    with pytest.raises(DataSourceError, match="'nope'"):
        source.read("nope")
    with pytest.raises(ChangesNotSupported):
        source.read("project", since="v1")


def test_settings_and_missing_token(monkeypatch):
    monkeypatch.setenv("PROCINTEL_DATABRICKS_HOST", "https://dbc-test.cloud.databricks.com")
    monkeypatch.setenv("PROCINTEL_DATABRICKS_SCHEMA", "prism_dev.gold")
    monkeypatch.setenv("PROCINTEL_DATABRICKS_TOKEN", "MY_TOKEN_VAR")
    monkeypatch.delenv("MY_TOKEN_VAR", raising=False)
    with pytest.raises(DataSourceError, match="MY_TOKEN_VAR"):
        datasource.get("databricks")
    monkeypatch.setenv("MY_TOKEN_VAR", "x")
    s = datasource.get("databricks")
    assert (s.name, s.catalog, s.schema) == ("databricks", "prism_dev", "gold")
    s.close()


def test_an_api_error_names_the_answer():
    def refuse(request):
        return httpx.Response(400, json={"message": "Cannot create the resource, please try again later."})
    s = DatabricksSource(host="https://h", schema="a.b", token="t", warehouse="w", transport=httpx.MockTransport(refuse))
    with pytest.raises(DataSourceError, match="400: Cannot create the resource"):
        s.tables()
    s.close()
