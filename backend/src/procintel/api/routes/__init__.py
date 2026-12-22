"""Endpoint groups. A new group is a module with a `router`, listed in ROUTERS with the role it needs (None: open,
or the module guards its routes itself); roles are checked in the backend for every call (procintel.api.security)."""
from procintel.api.routes import (ask, assess, assistant, auth, conversations, dashboard, data, debug, evaluation, exports, feedback, figures, health, insights, intake, jobs, journey, media,
                                  metrics, monitoring, packages, pipeline, projects, prompts, settings, shadows, shares, timeline, webhooks)

ROUTERS = [
    (auth.router, None),         # sign-in is open; account management checks the admin role per route
    (health.router, None),
    (metrics.router, None),      # admin, or a scraper with PROCINTEL_METRICS_TOKEN: checked in the route
    (webhooks.router, None),     # source systems pushing changes: checked by their signature, not a session
    (dashboard.router, "planner"),
    (assess.router, "planner"),
    (ask.router, "planner"),
    (figures.router, "planner"),  # the image of a cited figure
    (exports.router, "planner"),  # Word files of a plan or an assessment, made from what the page sends
    (shares.router, "planner"),   # temporary read-only links to a plan or an assessment (signed-in users only)
    (media.router, "planner"),    # project photos and videos: any planner sees them; the uploader or an admin removes one
    (assistant.router, "planner"),  # the planning chat
    (conversations.router, "planner"),  # each user's saved conversations (plan chat and Ask), their own only
    (feedback.router, "planner"),  # its review listing needs admin (per route)
    (insights.router, "planner"),  # each planner's own watch-list and alerts
    (monitoring.router, "planner"),  # ongoing work; its status-rule routes need admin (per route)
    (journey.router, "planner"),    # the specialist journey: PPSD record, rule checks, award timing, signed brief, outcome
    (packages.router, "planner"),    # one package: documents, comparables, risks and lessons
    (timeline.router, "planner"),     # the predicted timeline of a package being planned
    (projects.router, "planner"),    # every project, and one project (the catalogue; monitoring covers active procurement)
    (settings.router, "admin"),
    (prompts.router, "admin"),
    (jobs.router, None),         # admin per route; reload also from the local refresh script
    (pipeline.router, "admin"),
    (data.router, "admin"),      # the data layer: sources, serving contract, syncs, the flow (procintel.datasource)
    (intake.router, "planner"),   # uploads: planners their own, admins all; approving needs admin (per route)
    (shadows.router, "admin"),
    (evaluation.router, "admin"),  # the Quality page: reading, labelling and runs
    (debug.router, "admin"),     # the Debugging tab: one document through the pipeline, in a sandbox
]
