"""One module per endpoint group. Each entry: the router, and the role every route in it needs (None: open or per route)."""
from procintel.api.routes import auth, chat, geospatial, health, packages, pending, portfolio, projects, search
from procintel.api.routes.workspace import WORKSPACE_ROUTERS

ROUTERS = [(health.router, None), (auth.router, None), (projects.router, "planner"),
           (portfolio.router, "planner"), (geospatial.router, "planner"), (chat.router, "planner"),
           (packages.router, "planner"), (search.router, "planner"),
           *((r, "planner") for r in WORKSPACE_ROUTERS),
           (pending.router, "planner")]
