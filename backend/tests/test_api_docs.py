"""docs/api/*.md: the tables between the api:generated markers must match the API, and every endpoint of the API
that has a page must be named in it. Fix a failure with  python -m procintel.api.docs_export  and commit the pages."""
import re

from procintel.api import docs_export, openapi_export


def test_the_generated_tables_in_every_api_page_are_current():
    old = docs_export.stale()
    assert not old, f"out of date: {[p.name for p in old]}; run: python -m procintel.api.docs_export"


def test_every_marker_names_a_real_endpoint():
    spec = openapi_export.spec()
    for page in docs_export.pages():
        for m in docs_export.MARKER.finditer(page.read_text()):
            assert m["method"].lower() in spec["paths"].get(m["path"], {}), f"{page.name}: {m['method']} {m['path']}"


def test_the_renderer_describes_parameters_and_a_body():
    spec = openapi_export.spec()
    projects = docs_export.render_block("GET", "/projects", spec)
    assert "`limit`" in projects and "query" in projects and "integer" in projects
    ask = docs_export.render_block("POST", "/ask", spec)
    assert "`question`" in ask and "yes" in ask
