import pytest

from procintel.core import paths


@pytest.fixture
def journey_db(tmp_path, monkeypatch):
    """The journey store never touches data/journey.duckdb."""
    monkeypatch.setattr(paths, "JOURNEY_DB", tmp_path / "journey.duckdb")
    return tmp_path / "journey.duckdb"
