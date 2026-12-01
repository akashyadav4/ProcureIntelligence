"""Keep the parameter and request-body tables in docs/api/*.md in step with the API.

The pages are written by hand, except for the tables between these two marker lines, which are generated from the
API description (the same one docs/api/openapi.json holds):

    <!-- api:generated GET /projects/{project_id} -->
    ...parameter and body tables, rewritten by this module...
    <!-- /api:generated -->

    PYTHONPATH=src .venv/bin/python -m procintel.api.docs_export          rewrite the tables in every page
    PYTHONPATH=src .venv/bin/python -m procintel.api.docs_export --check  exit 1 when a page is out of date

tests/test_api_docs.py runs the same check, so a changed endpoint cannot leave its page stale. A marker naming an
endpoint that no longer exists is an error too.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from procintel.api import openapi_export

PAGES = openapi_export.SPEC.parent                         # backend/docs/api
VERSION_PREFIX = "/v1"                                     # the pages name endpoints without it (every path is under it)
MARKER = re.compile(r"(<!-- api:generated (?P<method>[A-Z]+) (?P<path>\S+) -->\n)(?P<body>.*?)(<!-- /api:generated -->)",
                    re.DOTALL)


def _resolve(schema: dict, spec: dict) -> dict:
    """Follow a $ref to the schema it names."""
    while "$ref" in schema:
        schema = spec["components"]["schemas"][schema["$ref"].rsplit("/", 1)[1]]
    return schema


def type_of(schema: dict, spec: dict) -> str:
    """A short readable type: string, integer, array of string, string or null, one of a, b ..."""
    if "$ref" in schema:
        target = _resolve(schema, spec)
        return f"object ({schema['$ref'].rsplit('/', 1)[1]})" if target.get("properties") else type_of(target, spec)
    if "enum" in schema:
        return "one of " + ", ".join(f"`{v}`" for v in schema["enum"])
    if "anyOf" in schema or "oneOf" in schema:
        parts = [type_of(s, spec) for s in schema.get("anyOf", schema.get("oneOf"))]
        return " or ".join(dict.fromkeys(parts))
    kind = schema.get("type", "any")
    if kind == "array":
        return "array of " + type_of(schema.get("items", {}), spec)
    return f"{kind} ({schema['format']})" if schema.get("format") else kind


def _cell(text: str | None) -> str:
    return (text or "").replace("\n", " ").replace("|", "\\|").strip()


def _table(rows: list[tuple[str, str, str, str]], heads: tuple[str, ...]) -> str:
    lines = ["| " + " | ".join(heads) + " |", "|" + "---|" * len(heads)]
    lines += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(lines) + "\n"


def parameters(op: dict, spec: dict) -> str:
    rows = []
    for p in op.get("parameters", []):
        rows.append((f"`{p['name']}`", p["in"], type_of(p.get("schema", {}), spec),
                     ("yes" if p.get("required") else "no") + (f", default `{p['schema']['default']}`"
                                                                if "default" in p.get("schema", {}) else ""),
                     _cell(p.get("description"))))
    return ("**Parameters**\n\n" + _table([r[:4] + (r[4],) for r in rows], ("Name", "In", "Type", "Required", "Meaning"))
            ) if rows else ""


def body_fields(op: dict, spec: dict) -> str:
    content = (op.get("requestBody") or {}).get("content", {})
    media = content.get("application/json") or next(iter(content.values()), None)
    if not media:
        return ""
    schema = _resolve(media.get("schema", {}), spec)
    required = set(schema.get("required", []))
    props = schema.get("properties", {})
    if not props:                                             # a file upload, or a body with no declared fields
        kind = next(iter(content), "")
        return f"**Request body** (`{kind}`): {_cell(schema.get('description')) or 'see the example below'}\n"
    rows = [(f"`{name}`", type_of(s, spec), "yes" if name in required else "no", _cell(s.get("description")))
            for name, s in props.items()]
    return "**Request body** (`" + next(iter(content)) + "`)\n\n" + _table(rows, ("Field", "Type", "Required", "Meaning"))


def render_block(method: str, path: str, spec: dict) -> str:
    """The generated text for one endpoint (empty when it takes neither parameters nor a body)."""
    op = spec["paths"][VERSION_PREFIX + path][method.lower()]
    parts = [t for t in (parameters(op, spec), body_fields(op, spec)) if t]
    return ("\n".join(parts) if parts else "_No parameters and no request body._\n")


def render_page(text: str, spec: dict) -> str:
    """The page with every generated block rewritten. KeyError when a marker names an endpoint the API lacks."""
    def swap(m: re.Match) -> str:
        full = VERSION_PREFIX + m["path"]
        if full not in spec["paths"] or m["method"].lower() not in spec["paths"][full]:
            raise KeyError(f"{m['method']} {m['path']} is not an endpoint of the API")
        return m.group(1) + "\n" + render_block(m["method"], m["path"], spec) + "\n" + m.group(5)
    return MARKER.sub(swap, text)


def pages() -> list[Path]:
    return sorted(PAGES.glob("*.md"))


def stale() -> list[Path]:
    """Pages whose generated blocks differ from what the API says now."""
    spec = openapi_export.spec()
    return [p for p in pages() if render_page(p.read_text(), spec) != p.read_text()]


if __name__ == "__main__":
    spec_now = openapi_export.spec()
    if "--check" in sys.argv:
        old = stale()
        print("out of date: " + ", ".join(p.name for p in old) if old else "api docs are current")
        raise SystemExit(1 if old else 0)
    changed = 0
    for page in pages():
        new = render_page(page.read_text(), spec_now)
        if new != page.read_text():
            page.write_text(new)
            changed += 1
    print(f"rewrote the generated tables in {changed} page(s)")
