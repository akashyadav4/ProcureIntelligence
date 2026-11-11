"""The serving contract: the tables the backend reads, written down, and a check that any data source provides them.

The contract lives in contracts/serving/<version>/*.yaml, one file per topic. PROCINTEL_SERVING_CONTRACT picks the
version (default v0). Each table entry gives a description, the module that builds it, its key, a minimum row count,
its columns with types (DuckDB type names) and any known issues.

Checks per table, each with one of four outcomes:
  table present ............ fail when missing
  columns and types ........ fail when a listed column is missing or its type differs; warn on extra columns
  key unique and not null .. fail, or "known" when the table lists that issue in known_issues
  row count ................ fail below min_rows
  standard columns ......... fail when one is missing, has another type, a required one is blank, or a
                             classification is not one of the listed classes (contracts/serving/<v>/_standard.yaml)
A known issue that no longer occurs is reported as a warning, so the contract is corrected rather than left stale.

    python -m procintel.datasource.contract [--source local] [--version v0]   # exits 1 on any failure
"""
from __future__ import annotations

import os
import sys
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from procintel.core import paths
from procintel.datasource.base import DataSource

CONTRACT_DIR = paths.ROOT / "contracts" / "serving"
PASS, FAIL, KNOWN, WARN = "pass", "fail", "known", "warn"


@dataclass(frozen=True)
class TableContract:
    name: str
    topic: str
    description: str
    built_by: str
    key: list[str]
    min_rows: int
    columns: dict[str, str]
    known_issues: dict[str, str] = field(default_factory=dict)   # check name -> note
    kind: str = ""                   # observation, entity, link, evidence or derived (docs/data/data-model.md)
    target: str = ""                 # what it becomes in the target data model
    references: dict[str, dict] = field(default_factory=dict)   # column -> {"to": "table.column", "note": ...}


@dataclass(frozen=True)
class Result:
    table: str
    check: str
    status: str
    detail: str = ""


@dataclass(frozen=True)
class Standard:
    columns: dict[str, str]
    required: list[str]
    classifications: list[str]


@dataclass
class Report:
    version: str
    source: str
    results: list[Result]

    @property
    def ok(self) -> bool:
        return not any(r.status == FAIL for r in self.results)

    def counts(self) -> dict[str, int]:
        out = {PASS: 0, FAIL: 0, KNOWN: 0, WARN: 0}
        for r in self.results:
            out[r.status] += 1
        return out

    def as_dict(self) -> dict:
        return {"version": self.version, "source": self.source, "ok": self.ok, "counts": self.counts(),
                "results": [r.__dict__ for r in self.results]}


def selected_version() -> str:
    return os.environ.get("PROCINTEL_SERVING_CONTRACT", "").strip() or "v0"


def versions(root: Path = CONTRACT_DIR) -> list[str]:
    return sorted(p.name for p in root.iterdir() if p.is_dir()) if root.exists() else []


def _folder(version: str | None, root: Path) -> Path:
    folder = root / (version or selected_version())
    if not folder.is_dir():
        raise FileNotFoundError(f"no serving contract {folder.name!r} in {root}")
    return folder


def load_standard(version: str | None = None, root: Path = CONTRACT_DIR) -> Standard | None:
    """The standard columns every table carries (_standard.yaml), or None when the version defines none."""
    f = _folder(version, root) / "_standard.yaml"
    if not f.exists():
        return None
    doc = yaml.safe_load(f.read_text()) or {}
    return Standard(columns={c: _norm(t) for c, t in doc["standard_columns"].items()}, required=list(doc.get("required", [])),
                    classifications=list(doc.get("classifications", [])))


def load(version: str | None = None, root: Path = CONTRACT_DIR) -> dict[str, TableContract]:
    folder = _folder(version, root)
    tables: dict[str, TableContract] = {}
    for f in sorted(p for p in folder.glob("*.yaml") if not p.name.startswith("_")):
        doc = yaml.safe_load(f.read_text()) or {}
        for name, t in (doc.get("tables") or {}).items():
            if name in tables:
                raise ValueError(f"table {name!r} is defined twice ({tables[name].topic} and {f.stem})")
            tables[name] = TableContract(
                name=name, topic=f.stem, description=t.get("description", ""), built_by=t.get("built_by", ""),
                key=list(t["key"]), min_rows=int(t.get("min_rows", 1)),
                columns={c: _norm(ty) for c, ty in t["columns"].items()},
                known_issues={k["check"]: k.get("note", "") for k in t.get("known_issues") or []},
                kind=t.get("kind", ""), target=t.get("target", ""),
                references={c: (r if isinstance(r, dict) else {"to": r}) for c, r in (t.get("references") or {}).items()})
    for t in tables.values():   # a reference must name a column of this table and a column of a table in the contract
        for col, ref in t.references.items():
            to_table, _, to_col = str(ref.get("to", "")).partition(".")
            if col not in t.columns or to_table not in tables or to_col not in tables[to_table].columns:
                raise ValueError(f"{t.name}.{col}: reference to {ref.get('to')!r} does not name contract columns")
    return tables


def _norm(type_name: str) -> str:
    return " ".join(str(type_name).upper().split())


def _q(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def check(source: DataSource, version: str | None = None, root: Path = CONTRACT_DIR) -> Report:
    version = version or selected_version()
    contract = load(version, root)
    std = load_standard(version, root)
    present = {t.name: t for t in source.tables()}
    results: list[Result] = []
    for name, c in sorted(contract.items()):
        info = present.get(name)
        if info is None:
            results.append(Result(name, "present", FAIL, "table missing"))
            continue
        results.append(Result(name, "present", PASS))
        actual = {k: _norm(v) for k, v in info.columns.items()}
        results.append(_columns(c, {k: v for k, v in actual.items() if not (std and k in std.columns)}))
        if all(k in info.columns for k in c.key):
            results.append(_key(c, source))
        else:
            results.append(Result(name, "key_unique", FAIL, "a key column is missing"))
        results.append(Result(name, "min_rows", PASS if info.rows >= c.min_rows else FAIL,
                              f"{info.rows} rows (minimum {c.min_rows})"))
        if std:
            results.append(_standard(c, std, actual, source))
    return Report(version=version, source=source.name, results=results)


def _columns(c: TableContract, actual: dict[str, str]) -> Result:
    missing = [k for k in c.columns if k not in actual]
    changed = [f"{k}: {actual[k]} (contract {t})" for k, t in c.columns.items() if k in actual and actual[k] != t]
    extra = [k for k in actual if k not in c.columns]
    if missing or changed:
        parts = ([f"missing {', '.join(missing)}"] if missing else []) + ([f"type changed {'; '.join(changed)}"] if changed else [])
        return Result(c.name, "columns", FAIL, "; ".join(parts))
    if extra:
        return Result(c.name, "columns", WARN, f"extra columns not in the contract: {', '.join(extra)}")
    return Result(c.name, "columns", PASS, f"{len(c.columns)} columns")


def _standard(c: TableContract, std: Standard, actual: dict[str, str], source: DataSource) -> Result:
    missing = [k for k in std.columns if k not in actual]
    changed = [f"{k}: {actual[k]} (contract {t})" for k, t in std.columns.items() if k in actual and actual[k] != t]
    if missing or changed:
        parts = ([f"missing {', '.join(missing)}"] if missing else []) + ([f"type changed {'; '.join(changed)}"] if changed else [])
        return Result(c.name, "standard", FAIL, "; ".join(parts))
    blanks = ", ".join(f"count(*) FILTER (WHERE {_q(k)} IS NULL)" for k in std.required)
    allowed = ", ".join("'" + v.replace("'", "''") + "'" for v in std.classifications)
    bad_class = f"count(*) FILTER (WHERE _classification NOT IN ({allowed}))" if allowed else "0"
    counts = source.read(c.name).aggregate(f"{blanks}, {bad_class}").fetchall()[0]
    problems = [f"{n} blank {k}" for k, n in zip(std.required, counts[:-1]) if n]
    if counts[-1]:
        problems.append(f"{counts[-1]} row(s) with an unknown classification")
    if problems:
        return Result(c.name, "standard", FAIL, "; ".join(problems))
    return Result(c.name, "standard", PASS, f"{len(std.columns)} standard columns filled")


def _key(c: TableContract, source: DataSource) -> Result:
    cols = ", ".join(_q(k) for k in c.key)
    nulls = " OR ".join(f"{_q(k)} IS NULL" for k in c.key)
    rel = source.read(c.name)
    n, distinct, null = rel.aggregate(f"count(*), count(DISTINCT ({cols})), count(*) FILTER (WHERE {nulls})").fetchall()[0]
    problem = []
    if n != distinct:
        problem.append(f"{n - distinct} duplicate key value(s)")
    if null:
        problem.append(f"{null} row(s) with a blank key")
    label = f"key ({', '.join(c.key)})"
    note = c.known_issues.get("key_unique")
    if problem:
        if note is not None:
            return Result(c.name, "key_unique", KNOWN, f"{label}: {'; '.join(problem)}. Known: {note}")
        return Result(c.name, "key_unique", FAIL, f"{label}: {'; '.join(problem)}")
    if note is not None:
        return Result(c.name, "key_unique", WARN, f"{label} is now unique: remove the known issue from the contract")
    return Result(c.name, "key_unique", PASS, label)


def main(argv: list[str]) -> int:
    from procintel import datasource
    args = dict(zip(argv[::2], argv[1::2]))
    src = datasource.get(args.get("--source"))
    try:
        report = check(src, args.get("--version"))
    finally:
        src.close()
    for r in report.results:
        if r.status != PASS:
            print(f"{r.status.upper():5} {r.table}.{r.check}: {r.detail}")
    c = report.counts()
    print(f"serving contract {report.version} on {report.source}: {c[PASS]} pass, {c[FAIL]} fail, {c[KNOWN]} known, "
          f"{c[WARN]} warn")
    return 0 if report.ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
