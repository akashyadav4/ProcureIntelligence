"""One module per endpoint group. Each entry: the router, and the role every route in it needs (None: open or per route)."""
from procintel.api.routes import auth, geospatial, health, pending, portfolio, projects

ROUTERS = [(health.router, None), (auth.router, None), (projects.router, "planner"),
           (portfolio.router, "planner"), (geospatial.router, "planner"),
           (pending.router, "planner")]
