"""User feedback on responses and what the feedback review asks a person to check."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from procintel.api import security
from procintel.api.schemas import FeedbackRequest, FeedbackResponse
from procintel.auth import service
from procintel.jobs import store as jobs_store
from procintel.learning import feedback, feedback_review

router = APIRouter()


@router.post(
    "/feedback",
    response_model=FeedbackResponse,
    summary="Rate an answer",
    description="""Record a rating, with an optional comment and the citation it concerns, for an earlier answer identified by its `responseId`.
Returns `{"ok": true, "feedbackId": "..."}`. Ratings are reviewed later by an admin.
**Who:** planner.
**Errors:** 400 invalid rating or unknown response; 401 not signed in.

Full guide: docs/api/feedback.md""",
    responses={400: {"description": "Invalid rating or unknown response"}, 401: {"description": "Not signed in"}},
)
def post_feedback(req: FeedbackRequest, request: Request) -> dict:
    try:
        fid = feedback.add(req.responseId, req.rating, req.citationId, req.comment,
                           user_id=service.pseudonym(security.user_of(request)))
        jobs_store.enqueue("feedback_review", "new feedback")  # runs when the app is idle
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"ok": True, "feedbackId": fid}


@router.get(
    "/feedback/review",
    dependencies=[Depends(security.require("admin"))],
    summary="List feedback for review",
    description="""List what feedback asks a person to look at, as of the last feedback review job.
Returns `items`, `demoted` (passages pushed down in results) and `demoteAfter` (how many separate responses must flag a passage before it is demoted).
**Who:** admin.
**Errors:** 401 not signed in; 403 admin only.

Full guide: docs/api/feedback.md""",
    responses={401: {"description": "Not signed in"}, 403: {"description": "Admin only"}},
)
def get_feedback_review() -> dict:
    """What feedback asks a person to look at, as of the last feedback_review job."""
    return {"items": feedback_review.items(), "demoted": sorted(feedback_review.load_demoted()),
            "demoteAfter": feedback_review.DEMOTE_MIN}
