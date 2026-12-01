# PRISM admin

The operator's web app for the PRISM backend: the data pipeline (connectors, event log, rules, uploads), models and
settings, evaluation, user accounts, and the Debugging tab for inspecting the pipeline one document at a time
([design](../backend/docs/debug-pipeline-design.md)). It also carries planner pages (Assess, Plan, Ask, Insights) for
occasional use; the planner product itself is [`frontend/`](../frontend/).

Next.js (App Router), TypeScript, Tailwind CSS. Node.js 20.9 or later.

## How it talks to the backend

The browser only ever calls this app. Every request to `/api/backend/<path>` is forwarded by
`src/app/api/backend/[...path]/route.ts` to the backend at `API_URL`, with the request's headers (including the
session cookie), so the backend checks roles on every call. `API_URL` is read on every request, so one build works
against any backend. Without it, the app answers from the built-in mock (`src/app/api/mock`, `src/mocks`), which is
enough to work on layouts without a backend.

| Setting | Where it is set | Meaning |
|---|---|---|
| `API_URL` | `.env.local` (local), the Vercel project settings, or the container environment | the backend's base address, e.g. `http://127.0.0.1:8000` |

`.env.local` is never committed.

## Run it

```sh
cd admin
npm ci
API_URL=http://127.0.0.1:8000 npm run dev      # http://localhost:3100
```

Start the backend first ([backend/README.md](../backend/README.md)). Admin pages need an administrator account.

Production build:

```sh
npm run build
API_URL=http://127.0.0.1:8000 npm start        # http://localhost:3100
```

If `npm run build` times out fetching Google Fonts while `curl` reaches them, Node is trying IPv6 first; build with
`NODE_OPTIONS=--dns-result-order=ipv4first`.

Container: `docker build -t prism-admin .`, then run it with `-e API_URL=...` (the address is not built into the image).

## Layout

| Path | What it holds |
|---|---|
| `src/app/` | one folder per page (route); `api/` holds the backend proxy and the mock |
| `src/components/` | components, one folder per area (pipeline, data, evaluation, insights, ...) |
| `src/lib/` | shared client code: the API client (`api/`), plan helpers, chart and map helpers |
| `src/mocks/` | mock responses used when `API_URL` is not set |

## Conventions

- One area, one folder: a new page goes under `src/app/<area>/`, its components under `src/components/<area>/`.
- Pages call the backend through the client in `src/lib/api/`, never with a hard-coded address.
- Run `npm run lint` before committing.
