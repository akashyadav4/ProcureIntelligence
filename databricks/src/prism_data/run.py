"""Create the tables, load bronze, build silver, and check the result.

    python -m prism_data.run --target local
    python -m prism_data.run --target databricks --settings config/settings.local.json
"""

import argparse
import json
import sys
import tempfile
from pathlib import Path

from prism_data.engine import DatabricksEngine, LocalEngine
from prism_data.load import load_bronze

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(__file__).resolve().parent
SCHEMAS = ("bronze", "silver", "gold", "ops")


def config() -> dict:
    return json.loads((ROOT / "config" / "pipeline.json").read_text())


def sql(engine, path: Path) -> str:
    statement = path.read_text()
    for name in SCHEMAS:
        statement = statement.replace("{" + name + "}", engine.schema(name))
    return statement


def create_tables(engine) -> None:
    for name in SCHEMAS:
        engine.run(f"CREATE SCHEMA IF NOT EXISTS {engine.schema(name)}")
    for table in config()["tables"]:
        engine.run(sql(engine, ROOT / "tables" / f"{table}.sql"))


def build_silver(engine) -> None:
    for name in config()["silver"]:
        engine.run(sql(engine, SOURCE / "silver" / f"{name}.sql"))


def build_gold(engine) -> None:
    for name in config()["gold"]:
        engine.run(sql(engine, SOURCE / "gold" / f"{name}.sql"))


def check(engine) -> list[tuple[str, str, int]]:
    found = []
    for name in config()["checks"]:
        found += [(row[0], row[1], int(row[2])) for row in engine.run(sql(engine, SOURCE / "checks" / f"{name}.sql"))]
    return found


def counts(engine) -> dict[str, int]:
    names = [t.split("/") for t in config()["tables"]]
    return {f"{n[0]}.{n[-1]}": int(engine.run(f"SELECT count(*) FROM {engine.schema(n[0])}.{n[-1]}")[0][0]) for n in names}


def pipeline(engine, data: Path) -> bool:
    create_tables(engine)
    load_bronze(engine, config()["bronze"], data)
    build_silver(engine)
    build_gold(engine)
    for table, rows in counts(engine).items():
        print(f"  {rows:6d}  {table}")
    ok = True
    for name, severity, failures in check(engine):
        verdict = "PASS" if failures == 0 else ("FAIL" if severity == "error" else "WARN")
        ok = ok and verdict != "FAIL"
        print(f"  {verdict}  {name}" + (f"  ({failures})" if failures else ""))
    return ok


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", choices=["local", "databricks"], required=True)
    parser.add_argument("--settings", default=str(ROOT / "config" / "settings.local.json"))
    parser.add_argument("--data", default=str(ROOT / "tests" / "sample"))
    parser.add_argument("--warehouse-dir", help="where local tables are kept; a new temporary folder if not given")
    parser.add_argument("--create-catalog", action="store_true")
    args = parser.parse_args()
    if args.target == "local":
        engine = LocalEngine(args.warehouse_dir or tempfile.mkdtemp(prefix="prism_data_"))
    else:
        engine = DatabricksEngine(**json.loads(Path(args.settings).read_text()))
        if args.create_catalog:
            engine.run(f"CREATE CATALOG IF NOT EXISTS {engine.catalog}")
    try:
        return 0 if pipeline(engine, Path(args.data)) else 1
    finally:
        engine.close()


if __name__ == "__main__":
    sys.exit(main())
