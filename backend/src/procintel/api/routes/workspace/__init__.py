"""The My Workspace API, one module per group of the specification."""
from procintel.api.routes.workspace import data, extensions, home, items, plans

WORKSPACE_ROUTERS = [home.router, plans.router, items.router, data.router, extensions.router]
