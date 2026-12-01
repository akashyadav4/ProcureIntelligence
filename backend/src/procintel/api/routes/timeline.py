"""The predicted timeline of a package that is still being planned. For planners and admins.

    POST /timeline-predictions     what the package is, and optionally when its tender will start -> predicted durations and dates

For a package already in the data use GET /packages/{id} (its own forecast); this is for one that is not tendered yet.
"""
from __future__ import annotations

from fastapi import APIRouter

from procintel.api.routes.assess import assessment
from procintel.api.schemas import AssessRequest
from procintel.timeline import predict
from procintel.timeline.schemas import TimelinePrediction, TimelineRequest

router = APIRouter(tags=["timeline"])


@router.post("/timeline-predictions", response_model=TimelinePrediction, summary="Predict the timeline of a package being planned",
             description="""Predicts how long a package that is still in **planning** will take, and, with `plannedTenderStart`, the dates.

Send what you know: country, procurement group, method, and optionally the estimated value, sector, a description and the project
(each sharpens the prediction). The answer has:
- **`award`**: predicted days from tender notice to award (`typicalDays`, the median) and the slow case (`slowDays`, 9 in 10 comparable
  packages), the chance it takes more than 180 days, and whether the figure comes from the trained model or from past packages (`basis`);
- **`comparable`**: the past packages it is compared with (scope, how many, median, quarters and 90th percentile);
- **`stages`**: the four stages (plan, bidding, signing, contract) with typical and slow lengths;
- **`milestones`**: tender notice, award, contract signed and contract end, typical and slow, **only when `plannedTenderStart` is given**.

It is a statistic over past World Bank packages, not a promise: show `caveats`. For a package already in the data use
`GET /v1/packages/{id}`; `POST /v1/monitoring/forecast` is for packages already under way, not for a start date in the future.

**Who:** planner (the bearer token works). **Errors:** 400 invalid input (for example a missing country, group or method).

Full guide: docs/api/timeline.md""")
def post_timeline_prediction(req: TimelineRequest) -> dict:
    body = AssessRequest(countryCode=req.countryCode, procGroup=req.procGroup, methodCode=req.methodCode, sector=req.sector,
                         estimatedValueUsd=req.estimatedValueUsd, description=req.description, projectId=req.projectId,
                         withPrecedents=False).model_dump()      # the lessons take a model call and are not part of a timeline
    return predict.predict(assessment(body), req.plannedTenderStart)
