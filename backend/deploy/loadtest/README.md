# Load test

`scripts/loadtest.py` drives the API with virtual users and reports latency, errors and throughput, so the deployment
size in [docs/azure.md](../../docs/azure.md) ("A starting size") can be replaced by measurement. Python standard library plus `httpx`.

**Cost warning.** `ask`, `plan-check` and `mixed` call language models and cost money (an answer makes several calls;
a plan check up to one per check). Keep users low (the tool warns above 2 users). Run `reads` and `timeline` freely.

## Run

```
export LOADTEST_TOKEN=...            # or --token-file ~/.procintel-api-token (never printed)
python scripts/loadtest.py --base-url http://localhost:8000 --scenario reads --users 50 --duration 120 --ramp 30 --think 1 --out reads.json
python scripts/loadtest.py --base-url ... --scenario timeline --users 20 --duration 60
python scripts/loadtest.py --base-url ... --scenario ask --users 2 --duration 60 --think 5
python scripts/loadtest.py --base-url ... --scenario plan-check --users 1 --duration 60
python scripts/loadtest.py --base-url ... --scenario mixed --users 10 --duration 300 --yes   # 70% reads, 10% timeline, 15% ask, 5% plan-check
```

Options: `--users` concurrent users, `--ramp` seconds over which they are added, `--think` pause between a user's calls,
`--timeout` total seconds per request (default 120), `--metrics-url` a JSON endpoint to sample server memory from (skipped when absent),
`--seed`, `--out` JSON file. Ctrl-C stops early and still prints and writes the partial results.

## Reading the output

One row per endpoint plus OVERALL (and per scenario group for `mixed`): `count`, `err` (errors), latency in seconds
(`min`, `p50`, `p95`, `p99`, `max`) and `req/s` over the whole run. Below it, errors by HTTP status (401, 429, 5xx) or exception name
(`ReadTimeout`, `TotalTimeout`, `ConnectError`). Errors are counted, never fatal; their latency is included. Look first at the error
count, then p95, then whether p95 grows as users grow. The JSON holds the same numbers (`overall`, `groups`, `endpoints`, `memory`).

## Targets and pass/fail

From docs/azure.md: reads p95 under 2 s, answers (`ask`, `plan-check`) under 30 s, no memory growth over an hour.

```
--assert "reads:p95=2.0,ask:p95=30,plan-check:p95=30,error-rate=0.01"
```

`[scope:]metric=limit`; scope is a scenario group (`reads`, `timeline`, `ask`, `plan-check`) or an endpoint label such as
`"GET /v1/projects"`; no scope means overall; metrics `p50 p95 p99 min max error-rate`. Exit code 1 when any limit is broken (or the
scope has no data), 2 for a bad argument or failed setup, else 0.

## Hour-long soak

Hold a steady, modest load and watch memory, from the server side (container metrics) or with `--metrics-url` if the API serves one:

```
python scripts/loadtest.py --base-url ... --scenario reads --users 30 --think 1 --duration 3600 --ramp 60 \
  --metrics-url http://.../v1/metrics --out soak.json --assert "reads:p95=2.0,error-rate=0.01"
```

Compare the first and last memory samples (printed, and in `memory` in the JSON); steady growth means a leak. Without a metrics endpoint,
read the replica's memory in the Azure portal over the same hour. Fixtures (project and package ids) come from the live data, so the target must have projects loaded.
