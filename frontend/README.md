# PRISM frontend

## Description

PRISM (Procurement Risk, Intelligence & Strategic Management) helps World Bank staff plan and monitor procurement. It brings package records, planned dates, comparable procurements, and lessons from past projects into one workspace.

The interface starts with the decisions staff need to make. The top bar has six sections: Search and Chat, Portfolio, My Workspace, Browse, Explore, and Data Workbench. Portfolio shows upcoming milestones and packages that need attention. My Workspace holds projects, procurement plans, documents, the simulation sandbox, and extensions. Each package opens with an overview. Tabs show the plan, next steps, timeline, comparables, risks, and lessons. Users can open supporting records where they review a finding. Pixie answers questions and opens relevant views while keeping the current project or package in context.

## Code architecture

The frontend uses Next.js App Router, React, and TypeScript. Paths below are relative to `frontend/`.

| Path | What it contains |
| --- | --- |
| [`app/page.tsx`](app/page.tsx), [`components/landing/`](components/landing/), [`components/hero/`](components/hero/) | The landing page, workflow examples, and hero illustrations |
| [`app/workspace/page.tsx`](app/workspace/page.tsx), [`app/workspace/workspace.tsx`](app/workspace/workspace.tsx) | The workspace route and the client component that coordinates views, URL state, and saved projects |
| [`app/workspace/home/`](app/workspace/home/) | Attention lists, the tender outlook, and recent work, shown in [Portfolio](app/portfolio/page.tsx) and the workspace overview |
| [`app/(spaces)/`](<app/(spaces)/>) | The parts of My Workspace apart from Projects, Browse, Explore, and Data Workbench |
| [`app/assistant/`](app/assistant/) | Search and Chat, one page |
| [`app/workspace/projects/`](app/workspace/projects/) | Project cards, the project catalog, and project documents |
| [`app/workspace/packages/`](app/workspace/packages/) | Package detail tabs and the data helpers they use |
| [`app/workspace/pixie/`](app/workspace/pixie/) | Chat, voice, saved conversations, and Pixie's navigation commands |
| [`app/workspace/navigation/`](app/workspace/navigation/) | Workspace navigation, chat history links, and search |
| [`app/workspace/monitoring/`](app/workspace/monitoring/) | Monitoring requests, response types, and loading and error states |
| [`app/workspace/demo-account/`](app/workspace/demo-account/) | Demo sign-in and storage for browser and demo sessions |
| [`app/api/`](app/api/), [`scripts/`](scripts/) | Server routes for monitoring, Pixie, and the demo profile, plus the demo seed script |
| [`components/ui/`](components/ui/), [`public/`](public/) | Shared UI components and static assets |

Workspace features call the Next.js routes under `app/api/`. These routes connect to the hosted procurement API or local demo services. The pages show records from the backend only: a part the backend does not have yet says so. The guest workspace saves state in browser storage. The James demo account saves state in SQLite.

The simulation sandbox plays the finished tenders of a plan's country against its dates. The numbers come from the records of `/v1/geospatial` ([`tender-times.ts`](app/workspace/planning/tender-times.ts)). Price and weather tests need `/v1/scenario-options` and `/v1/scenarios`, which the backend does not have yet.

To contribute, start at the route for the screen you want to change. Follow its imports to the feature folder. Keep feature components, data helpers, and their tests together. Use `app/globals.css` for shared styles and `app/workspace/workspace.css` for styles shared across workspace views. Read service credentials from the environment in server routes.

## Setup for local development

Use Node.js 20.9 or later and npm. The James demo account requires Node.js 22.13 or later.

From the repository root, run:

```sh
cd frontend
npm ci
npm run dev
```

Open the workspace. The Projects page lists the projects of the backend, and opening one adds it to your workspace. [Local workspace](http://localhost:3000/workspace)

### Optional services

`frontend/.env.example` lists every variable. The whole stack (backend, admin app and this frontend) also runs in containers: see [backend/docs/local-stack.md](../backend/docs/local-stack.md).

Add these variables to `frontend/.env.local` when you need the corresponding feature.

| Variable | What it enables |
| --- | --- |
| `PROCINTEL_API_URL` | The backend to talk to. Unset: the hosted demo backend. Your own: `http://127.0.0.1:8100` (the Docker stack) or `http://127.0.0.1:8000` |
| `PROCINTEL_MONITORING_TOKEN` | Live procurement records, Pixie answers with sources, and James demo data. For your own backend: its `PROCINTEL_API_TOKEN` |
| `GEMINI_API_KEY` or `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini support for Pixie navigation requests |
| `PRISM_DEMO_DB_PATH` | A different SQLite path for the James demo. The default is `.prism/demo.sqlite` within `frontend/`. |

To set up the James demo account, start the frontend on port 3000 with the monitoring token configured. Run the seed script from a second terminal in `frontend/`.

```sh
node scripts/seed-james.mjs
```

Use `--refresh` to refresh the demo selection and its plan dates. If you set a custom database path, use the same value for the server and the seed script. Open the account menu in the workspace and select **Sign in as James**.

Pixie uses the browser voice if Pocket TTS is unavailable. Use `uv` to start Pocket TTS on port 8000 in a second terminal.

```sh
uvx pocket-tts serve --host 127.0.0.1 --default-voice alba
```

### Check and preview the frontend

Run these commands from `frontend/`.

```sh
npm run lint
npm run build
```

Stop the development server to free port 3000. Run `npm run start` to preview the production build.
