# PRISM frontend

The PRISM web app: a Next.js product overview that shows how World Bank staff could plan a procurement package and
review the evidence behind a draft brief. The demo uses fictional data.

[Open the live demo](https://procureintelligence.vercel.app/) · [Repository overview](../README.md)

## Run it

Use Node.js 20.9 or later. Run these commands from this folder (`frontend/`).

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm run lint` and `npm run build` to check the app.

## Layout

```
app/          pages, layout and global styles (globals.css, landing.css, motion.css)
components/   landing/ (hero, workflow, timeline, evidence, review, sign-in, faq), ui/ (shadcn), prism-mark
public/       static assets
```

## Deploying

The live demo is on Vercel. Since the app moved into `frontend/`, the Vercel project's **Root Directory** must be
set to `frontend` (Project Settings → Build and Deployment) before a deploy from this layout.
