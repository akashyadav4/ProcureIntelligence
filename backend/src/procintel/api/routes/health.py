"""Is the API up, and is there data."""
from __future__ import annotations

from fastapi import APIRouter

from procintel.core import paths

router = APIRouter(tags=["health"])


@router.get("/health", summary="Check the API", description="**Who:** open. `hasData` is false until the first sync.")
def health() -> dict:
    return {"ok": True, "hasData": paths.DB_PATH.exists()}
