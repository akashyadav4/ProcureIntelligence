# Health (`/health`)

A liveness check, open to everyone (no sign-in, no token). Overview: [README](README.md).

## `GET /health`

<!-- api:generated GET /health -->

_No parameters and no request body._

<!-- /api:generated -->

```
curl https://<backend>/v1/health
→ {"ok": true}
```

Verified: **200** `{"ok": true}`. It says the server process is up and answering; it does **not** check the data, the models or a source
(use [`/freshness`](monitoring.md) for how current each source is, and the admin [`/data/overview`](data.md) for the layers). Use it for a
container or load-balancer health check.
