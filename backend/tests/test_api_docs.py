"""docs/api/*.md: the tables between the api:generated markers must match the API, and every endpoint of the API
that has a page must be named in it. Fix a failure with  python -m procintel.api.docs_export  and commit the pages."""
import re

from procintel.api import docs_export, openapi_export


def test_the_generated_tables_in_every_api_page_are_current():
    old = docs_export.stale()
    assert not old, f"out of date: {[p.name for p in old]}; run: python -m procintel.api.docs_export"


def test_the_release_number_agrees_with_the_url_version_and_the_changelog():
    from procintel.api import app as app_module
    spec = openapi_export.spec()
    assert spec["info"]["version"] == app_module.API_RELEASE and app_module.API_RELEASE.startswith(app_module.API_VERSION + ".")
    assert app_module.VERSION_PREFIX == "/v" + app_module.API_VERSION and all(p.startswith(app_module.VERSION_PREFIX + "/") for p in spec["paths"])
    changelog = (docs_export.PAGES / "CHANGELOG.md").read_text()
    assert f"## {app_module.API_RELEASE} (" in changelog, "add a line for this release to docs/api/CHANGELOG.md"


def test_every_marker_names_a_real_endpoint():
    spec = openapi_export.spec()
    for page in docs_export.pages():
        for m in docs_export.MARKER.finditer(page.read_text()):
            assert m["method"].lower() in spec["paths"].get("/v1" + m["path"], {}), f"{page.name}: {m['method']} {m['path']}"


def test_the_renderer_describes_parameters_and_a_body():
    spec = openapi_export.spec()
    projects = docs_export.render_block("GET", "/projects", spec)
    assert "`limit`" in projects and "query" in projects and "integer" in projects
    ask = docs_export.render_block("POST", "/ask", spec)
    assert "`question`" in ask and "yes" in ask


# documented by hand in README.md ("Projects"): the two catalogue routes keep their long written section
HAND_WRITTEN = {("GET", "/projects"), ("GET", "/projects/{project_id}")}


def test_every_endpoint_of_the_api_has_a_documented_page_entry():
    spec = openapi_export.spec()
    operations = {(m.upper(), p.removeprefix("/v1")) for p, v in spec["paths"].items() for m in v}
    documented = {(m["method"], m["path"]) for page in docs_export.pages() for m in docs_export.MARKER.finditer(page.read_text())}
    missing = sorted(operations - documented - HAND_WRITTEN)
    assert not missing, f"no entry in docs/api/*.md for: {missing}; add one with an api:generated marker"


def test_every_endpoint_explains_itself_in_the_api_description():
    """What Swagger shows: a plain summary, a description, a documented parameter, and a group that is described."""
    from procintel.api import tags
    spec = openapi_export.spec()
    problems = []
    for path, methods in spec["paths"].items():
        for method, op in methods.items():
            where = f"{method.upper()} {path}"
            words = op.get("summary", "").split()
            if len(words) < 2 and not path.endswith("/health") or len(words) > 8:
                problems.append(f"{where}: the summary should be 2 to 8 words")
            if len(words) >= 2 and all(w[:1].isupper() for w in words):
                problems.append(f"{where}: the summary '{op['summary']}' looks auto-generated (every word capitalised)")
            if len(op.get("description", "")) < 60:
                problems.append(f"{where}: no description")
            problems += [f"{where}: parameter {p['name']} has no description" for p in op.get("parameters", []) if not p.get("description")]
            if not set(op.get("tags", [])) & set(tags.NAMES):
                problems.append(f"{where}: not in a described group (api/tags.py)")
    assert not problems, "\n".join(problems[:30])


def test_request_fields_have_descriptions():
    schemas = openapi_export.spec()["components"]["schemas"]
    undescribed = [f"{name}.{field}" for name, s in schemas.items() if name.endswith(("Request", "Update", "Save", "Activate", "Label", "Question"))
                   for field, d in s.get("properties", {}).items() if not d.get("description") and "$ref" not in d]
    assert not undescribed, undescribed[:30]
