"""Webhooks for sources in push mode (procintel.pipeline.webhook). Open to the network on purpose: the caller is a
source system, not a signed-in user, so every request is checked by its signature instead."""
from __future__ import annotations

import json

from fastapi import APIRouter, Path, Request
from fastapi.responses import JSONResponse

from procintel.core import intake
from procintel.pipeline import webhook

router = APIRouter()
MAX_BYTES = 5 * 1024 * 1024


@router.post("/connectors/{name}/webhook",
    summary="Push changed items from a source",
    description="""Lets a source system push its new or changed items instead of being polled.

Returns `batch` (id), `items`, `events` and `job` (id or null).

**Who:** open to the network; the caller is checked by its `X-Signature: sha256=<hex>` header (HMAC-SHA256 of the raw body with the connector's secret), not by sign-in.

**Inputs:** `name` is an entity type such as `Notice`; the body is JSON `{"items": [...]}`, 1 to 5000 items, at most 5 MB.

**Errors:** 400 not JSON, no items, or an item lacks its key; 401 bad or missing signature; 403 push not set up; 404 no such connector; 409 connector is in poll mode; 413 over 5 MB; 503 intake off (retry later).

Full guide: docs/api/webhooks.md""",
    responses={400: {"description": "Body is not JSON, items missing or too many, or an item lacks its key."}, 401: {"description": "Bad or missing signature."}, 403: {"description": "Push is not set up for this connector."}, 404: {"description": "No such connector."}, 409: {"description": "The connector is in poll mode."}, 413: {"description": "The body is over 5 MB."}, 503: {"description": "Data intake is switched off; deliver again after the Retry-After delay."}},
)
async def post_webhook(request: Request, name: str = Path(..., description="The entity type to push, for example `Notice` (see the connector list).")) -> dict:
    if not intake.is_on():   # nothing is stored; the sender is asked to deliver again later
        return JSONResponse({"error": intake.message("the webhook")}, status_code=503,
                            headers={"Retry-After": str(intake.RETRY_AFTER)})
    if int(request.headers.get("content-length") or 0) > MAX_BYTES:
        return JSONResponse({"error": f"body over {MAX_BYTES // 2**20} MB"}, status_code=413)
    body = await request.body()
    if len(body) > MAX_BYTES:
        return JSONResponse({"error": f"body over {MAX_BYTES // 2**20} MB"}, status_code=413)
    try:
        payload = json.loads(body or b"{}")
    except ValueError:
        return JSONResponse({"error": "body is not JSON"}, status_code=400)
    try:
        return webhook.receive(name, body, request.headers.get("x-signature"), payload if isinstance(payload, dict) else {})
    except webhook.Refused as e:
        return JSONResponse({"error": str(e)}, status_code=e.status)
