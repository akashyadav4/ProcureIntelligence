"""One module per endpoint group. Each entry: the router, and the role every route in it needs (None: open or per route)."""
from procintel.api.routes import auth, health, pending, projects

ROUTERS = [(health.router, None), (auth.router, None), (projects.router, "planner"),
           (pending.router, "planner")]
