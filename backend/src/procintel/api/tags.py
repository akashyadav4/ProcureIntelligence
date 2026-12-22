"""The groups the API description (Swagger UI, /docs) shows endpoints under, each with a plain description.

A router that declares no tags of its own gets one, named after the first part of its first path; ALIASES maps the few routers
whose first path names something else. tests/test_api_docs.py fails when an endpoint is under a group that is not described here.
"""
from __future__ import annotations

DESCRIPTIONS = [
    {"name": "auth", "description": "Sign in, sign out, who am I, and account management (admin). The shared bearer token acts as a planner. Guide: docs/api/auth.md"},
    {"name": "projects", "description": "Every project, with filters and paging, and one project with its reports and their links. Guide: docs/api/README.md"},
    {"name": "packages", "description": "One procurement package with its documents and comparable packages, its risks and lessons from past projects, and a check of a plan you provide against a checklist. Guides: docs/api/packages.md, docs/api/plan-check.md"},
    {"name": "timeline", "description": "The predicted timeline of a package that is still being planned: durations, and dates from a planned tender start. Guide: docs/api/timeline.md"},
    {"name": "monitoring", "description": "Projects and packages with procurement under way, their status and live forecasts, and how fresh each data source is. Guide: docs/api/monitoring.md"},
    {"name": "assess", "description": "Assess a package you plan to buy: how long awards like it took, the risks and similar past packages; and the values the form offers. Guide: docs/api/assess.md"},
    {"name": "ask", "description": "Cited answers to free-text questions about procurement, whole or streamed, and the full passage behind a citation. Guide: docs/api/ask.md"},
    {"name": "assistant", "description": "The planning chat: turns the planner's message into a checked edit of the plan. Guide: docs/api/assistant.md"},
    {"name": "conversations", "description": "Each signed-in user's own saved chats. Guide: docs/api/conversations.md"},
    {"name": "dashboard", "description": "Headline numbers, rankings, trends, heat map and the records behind each number. Guide: docs/api/dashboard.md"},
    {"name": "insights", "description": "A planner's watch-list and alerts, recommendations for a planned package, and award-time trends. Guide: docs/api/insights.md"},
    {"name": "intake", "description": "Upload a report and follow it through reading, classifying and linking; admins approve a planner's completion report. Guide: docs/api/intake.md"},
    {"name": "media", "description": "Photos and videos attached to a project or package. Guide: docs/api/media.md"},
    {"name": "exports", "description": "Word files of a plan or an assessment, made from what the page sends. Guide: docs/api/exports.md"},
    {"name": "journey", "description": "The Procurement Specialist journey: the rule pack, the PPSD record, rule checks, award timing, the signed planning brief and outcomes. Guide: docs/api/journey.md"},
    {"name": "shares", "description": "Temporary read-only links to a snapshot of a plan or an assessment. Guide: docs/api/shares.md"},
    {"name": "figures", "description": "The image of a figure cited as evidence. Guide: docs/api/figures.md"},
    {"name": "feedback", "description": "Ratings of answers, and (admin) what the feedback asks a person to check. Guide: docs/api/feedback.md"},
    {"name": "config", "description": "Admin: runtime settings, saved profiles, model API keys and the one-click model switch. Guide: docs/api/config.md"},
    {"name": "prompts", "description": "Admin: the instructions given to the language model, their versions, saving a candidate and activating one. Guide: docs/api/prompts.md"},
    {"name": "jobs", "description": "Admin: the background job queue, and loading refreshed data without a restart. Guide: docs/api/jobs.md"},
    {"name": "pipeline", "description": "Admin: change detection: the sources, the events found, the rules that react, and running detection now. Guide: docs/api/pipeline.md"},
    {"name": "data", "description": "Admin: the data layers, the data model, the target architecture, the data-intake switch, source checks and syncs. Guide: docs/api/data.md"},
    {"name": "evaluation", "description": "Admin: answer and search quality over time, and the queue where a person confirms what the judge decided. Guide: docs/api/evaluation.md"},
    {"name": "shadows", "description": "Admin: candidate data builds, evaluated beside the live data before use. Guide: docs/api/shadows.md"},
    {"name": "debug", "description": "Admin: the Debugging tab: run one PDF through the pipeline stage by stage in a sandbox. Guide: docs/api/debug.md"},
    {"name": "webhooks", "description": "Open, signed: a source system pushes its new or changed items. Guide: docs/api/webhooks.md"},
    {"name": "health", "description": "Is the server up. Open. Guide: docs/api/health.md"},
]
NAMES = [t["name"] for t in DESCRIPTIONS]
ALIASES = {"export": "exports", "options": "assess", "admin": "jobs", "connectors": "webhooks", "freshness": "monitoring", "passages": "ask"}


def for_router(router) -> list[str]:
    """The group for a router that has none of its own (an empty list when it already declares tags)."""
    if router.tags or not router.routes:
        return []
    first = router.routes[0].path.strip("/").split("/")[0]
    return [ALIASES.get(first, first)]
