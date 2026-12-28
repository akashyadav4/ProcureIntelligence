"""Endpoints of the earlier backend that will return once their data is in gold. Until then they answer 501 with one shape,
so a caller can tell "not built yet" from a wrong address. To bring one back: write its route and remove its line here.
"""
from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import JSONResponse

router = APIRouter(tags=["not available yet"])

PENDING = [
    ("POST", "/geospatial/data", "adding your own data"),
    ("POST", "/geospatial/ask", "the map assistant"),
    ("GET", "/projects/{project_id}/documents", "project documents and timelines"),
    ("GET", "/projects/{project_id}/package-timelines", "project documents and timelines"),
    ("GET", "/packages/{package_id:path}/risks-and-lessons", "packages"),
    ("GET", "/packages/{package_id:path}/map", "packages"),
    ("GET", "/packages/{package_id:path}/timeline", "packages"),
    ("GET", "/packages/{package_id:path}/actions", "packages"),
    ("GET", "/packages/{package_id:path}", "packages"),
    ("GET", "/plan-checks", "packages"),
    ("POST", "/packages/{package_id:path}/plan-check", "packages"),
    ("GET", "/monitoring/projects", "monitoring"),
    ("GET", "/freshness", "monitoring"),
    ("GET", "/monitoring/map", "monitoring"),
    ("GET", "/monitoring/projects/{project_id}", "monitoring"),
    ("GET", "/monitoring/package", "monitoring"),
    ("POST", "/monitoring/forecast", "monitoring"),
    ("GET", "/monitoring/status-rules", "monitoring"),
    ("POST", "/monitoring/status-rules/dry-run", "monitoring"),
    ("PUT", "/monitoring/status-rules", "monitoring"),
    ("GET", "/dashboard", "the dashboard"),
    ("GET", "/dashboard/ranking", "the dashboard"),
    ("GET", "/dashboard/heatmap", "the dashboard"),
    ("GET", "/dashboard/records", "the dashboard"),
    ("GET", "/dashboard/recent", "the dashboard"),
    ("GET", "/insights/watch", "insights"),
    ("PUT", "/insights/watch", "insights"),
    ("GET", "/insights/alerts", "insights"),
    ("POST", "/insights/alerts/read", "insights"),
    ("POST", "/insights/recommendations", "insights"),
    ("GET", "/insights/recommendations/history", "insights"),
    ("GET", "/insights/trend", "insights"),
    ("POST", "/timeline-predictions", "timeline predictions"),
    ("GET", "/options", "assessments"),
    ("POST", "/assess", "assessments"),
    ("POST", "/assess/goal", "assessments"),
    ("POST", "/ask", "questions and answers"),
    ("POST", "/ask/stream", "questions and answers"),
    ("GET", "/passages/{chunk_id}", "questions and answers"),
    ("POST", "/assistant/plan", "the planning assistant"),
    ("POST", "/assistant/summarize", "the planning assistant"),
    ("GET", "/conversations", "conversations"),
    ("GET", "/conversations/{conversation_id}", "conversations"),
    ("PUT", "/conversations/{conversation_id}", "conversations"),
    ("DELETE", "/conversations/{conversation_id}", "conversations"),
    ("POST", "/feedback", "feedback"),
    ("GET", "/feedback/review", "feedback"),
    ("POST", "/export/plan", "exports"),
    ("POST", "/export/assessment", "exports"),
    ("POST", "/shares", "shared links"),
    ("GET", "/shares/{share_id}", "shared links"),
    ("PUT", "/shares/{share_id}", "shared links"),
    ("DELETE", "/shares/{share_id}", "shared links"),
    ("POST", "/media", "media"),
    ("GET", "/media", "media"),
    ("GET", "/media/{media_id}/file", "media"),
    ("DELETE", "/media/{media_id}", "media"),
    ("GET", "/figures/{doc_id}/{figure_number}", "figures"),
]


def _handler(feature: str):
    def not_available() -> JSONResponse:
        return JSONResponse({"error": f"{feature} is not available yet on the new data model", "code": "not_available",
                             "feature": feature}, status_code=501)
    return not_available


for number, (method, path, feature) in enumerate(PENDING):
    router.add_api_route(path, _handler(feature), methods=[method], name=f"pending_{number}", status_code=501,
                         summary=f"Not available yet: {feature}")
