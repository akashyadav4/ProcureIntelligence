# PRISM frontend

PRISM uses procurement records and lessons from past projects to help staff plan packages and review draft briefs.

[Open the live demo](https://procureintelligence.vercel.app/) · [Repository overview](../README.md)

## Run it

Use Node.js 20.9 or later. Run these commands from this folder (`frontend/`).

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm run lint` and `npm run build` to check the app.

### James demo account

The local demo uses SQLite and requires Node.js 22.13 or later. With the dev server running and `PROCINTEL_MONITORING_TOKEN` configured, run `node scripts/seed-james.mjs` once. The seed uses real projects, packages, and plan dates from the monitoring API. Use `node scripts/seed-james.mjs --refresh` to add the demo selection and refresh its plan dates. The profile API loads James’s saved plans on Home so the chart can show upcoming milestones as soon as his workspace loads.

Open the avatar at the bottom of the workspace sidebar. Select **Sign in as James**. James’s projects, tracked packages, chats, Pixie settings, and recent work are saved in `.prism/demo.sqlite`. Set `PRISM_DEMO_DB_PATH` before starting the server and seeding if you need a different file location. The demo sign-in is available on the local server.

### Pixie and voice

Pixie can open pages and procurement tabs for projects in your workspace. Try “Show me risks and lessons for Road rehabilitation works” after you add the sample project. Common commands work locally. Set `GEMINI_API_KEY` in `.env.local` for flexible phrasing.

Select **Voice input** on Pixie to speak a command. Use **Settings** on Pixie to control spoken replies. The bell lists saved chats. Pixie keeps the current chat until you select another chat or start a new one.

For the local demo, start Pocket TTS in a second terminal. It downloads its model on the first run.

```sh
uvx pocket-tts serve --host 127.0.0.1 --default-voice alba
```

Pixie uses Pocket TTS for **Read aloud** and spoken replies. If the local service is unavailable, Pixie uses the browser voice.
[Install uv](https://docs.astral.sh/uv/getting-started/installation/) · [Pocket TTS setup](https://github.com/kyutai-labs/pocket-tts#the-serve-command)

## Layout

```
app/          landing page, workspace, API routes, and styles
components/   landing sections, hero illustrations, and shared UI
public/       static assets
scripts/      James demo setup
```

## Deploying

The live demo is on Vercel. Since the app moved into `frontend/`, the Vercel project's **Root Directory** must be
set to `frontend` (Project Settings → Build and Deployment) before a deploy from this layout.
