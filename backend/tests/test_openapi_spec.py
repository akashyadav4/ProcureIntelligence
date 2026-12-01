"""docs/api/openapi.json is the API description other teams read; it must match the code."""
from procintel.api import openapi_export


def test_the_committed_openapi_spec_is_current():
    assert openapi_export.SPEC.exists(), "run: python -m procintel.api.openapi_export"
    assert openapi_export.SPEC.read_text() == openapi_export.render(), (
        "docs/api/openapi.json is out of date with the routes: run  python -m procintel.api.openapi_export  and commit it")
