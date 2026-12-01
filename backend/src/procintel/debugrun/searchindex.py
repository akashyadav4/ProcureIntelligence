"""The run's own search index: this document's passages, their vectors and tags, in the run's index.duckdb, laid out
the way answering.retrieve.Retriever reads the real corpus, so the run is searched by the real retriever.

    chunk_dbg        the passages (stage 6); a view named chunk points at it, for the retriever's tag lookups
    chunk_vec_dbg    their vectors (stage 7)
    chunk_tag        decision-model tags; chunk_problem: the answer model's problem check (stage 8)
    document_m, document_project, project    the one document and its project, as the retriever's query joins them

The passage table is deliberately not called "chunk": with chunk_table="chunk" the retriever would open the live
vector index; with another name it searches the vectors given here, in memory.
"""
from __future__ import annotations

from pathlib import Path

import duckdb

from procintel.answering.retrieve import Retriever
from procintel.core import embed

DOC_ID = "debug"              # the one document of a run
CHUNK_TABLE = "chunk_dbg"
VEC_TABLE = "chunk_vec_dbg"


def path(run_dir: Path) -> Path:
    return run_dir / "index.duckdb"


def connect(run_dir: Path) -> duckdb.DuckDBPyConnection:
    """A read-write connection to the run's index. Close it before open_retriever(), which opens the file read-only."""
    return duckdb.connect(str(path(run_dir)))


def write_passages(run_dir: Path, passages: list[dict], meta: dict) -> None:
    """The passages and the document they belong to, replacing whatever was there."""
    con = connect(run_dir)
    try:
        con.execute(f"CREATE OR REPLACE TABLE {CHUNK_TABLE} (chunk_id VARCHAR, doc_id VARCHAR, seq INTEGER, "
                    "section VARCHAR, para VARCHAR, kind VARCHAR, text VARCHAR)")
        con.executemany(f"INSERT INTO {CHUNK_TABLE} VALUES (?, ?, ?, ?, ?, ?, ?)",
                        [(chunk_id(p), DOC_ID, p["seq"], p["section"], p["para"], p["kind"], p["text"]) for p in passages])
        con.execute(f"CREATE OR REPLACE VIEW chunk AS SELECT * FROM {CHUNK_TABLE}")
        con.execute("CREATE OR REPLACE TABLE document_m (doc_id VARCHAR, title VARCHAR, doc_type VARCHAR, pdf_url VARCHAR)")
        con.execute("INSERT INTO document_m VALUES (?, ?, ?, NULL)",
                    [DOC_ID, (meta.get("title") or meta.get("filename") or "").strip(), meta.get("doc_type")])
        project = meta.get("project_id") or "this document"
        con.execute("CREATE OR REPLACE TABLE document_project (doc_id VARCHAR, project_id VARCHAR)")
        con.execute("INSERT INTO document_project VALUES (?, ?)", [DOC_ID, project])
        con.execute("CREATE OR REPLACE TABLE project (project_id VARCHAR, name VARCHAR, country_code VARCHAR)")
        con.execute("INSERT INTO project VALUES (?, ?, NULL)", [project, (meta.get("title") or "").strip()])
    finally:
        con.close()


def chunk_id(passage: dict) -> str:
    return f"{DOC_ID}:{passage['seq']}"


def text_hash(passage: dict) -> str:
    """The hash the retriever compares to tell a vector or tag is for the passage's current text."""
    return embed.text_hash(passage["section"], passage["text"])


def open_retriever(run_dir: Path) -> Retriever:
    """The real retriever over this run's index (vectors in memory when stage 7 stored them)."""
    return Retriever(db_path=path(run_dir), chunk_table=CHUNK_TABLE, vec_table=VEC_TABLE)
