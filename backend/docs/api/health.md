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

## `GET /metrics`

<!-- api:generated GET /metrics -->

**Parameters**

| Name | In | Type | Required | Meaning |
|---|---|---|---|---|
| `format` | query | one of `json`, `prometheus` | no, default `json` | json, or prometheus for the Prometheus text format |

<!-- /api:generated -->

What this server process has done since it started: requests and latency by route template (never the id), requests in flight, memory (`rssMb`) and the
hit rate of the views cache. Each replica answers for itself. Open to an admin, or to a caller sending `Authorization: Bearer <PROCINTEL_METRICS_TOKEN>`
(24 characters or more; it opens only this endpoint). `format=prometheus` returns the Prometheus text format.

Verified in the tests (`tests/test_metrics.py`) and against a two-replica local stack: **200** with `{"release", "pid", "inFlight", "requests", "rssMb", "viewsCache", "routes": [...]}`;
**401** with no sign-in; **403** for a planner. Latency percentiles are the upper bound of a fixed bucket, so they are estimates.
