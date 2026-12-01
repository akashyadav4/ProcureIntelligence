"""Write the API's OpenAPI description to docs/api/openapi.json, so it can be read, diffed in a pull request, and used
to generate client code without running the backend.

    python -m procintel.api.openapi_export

Run it after adding or changing an endpoint; tests/test_openapi_spec.py fails when the committed file is out of date.
"""
from __future__ import annotations

import json

from procintel.api.app import create_app
from procintel.core import paths

SPEC = paths.ROOT / "docs" / "api" / "openapi.json"       # the repo's backend folder (procintel.core.paths)


def spec() -> dict:
    """The description of every route, built from the code (the same document /openapi.json serves when docs are on)."""
    return create_app().openapi()


def render() -> str:
    return json.dumps(spec(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    SPEC.parent.mkdir(parents=True, exist_ok=True)
    SPEC.write_text(render())
    print(f"wrote {SPEC} ({len(spec()['paths'])} paths)")
