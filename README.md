# PRISM

PRISM explores how procurement records and lessons from past projects can inform procurement planning and draft briefs. The interactive features use records stored in the project.

[Open PRISM](https://procureintelligence.vercel.app/) · [Project documents](docs/README.md)

Use Node.js 20.9 or later. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm run lint` and `npm run build` to check the app.

Pixie can open pages and procurement tabs for projects in your workspace. Try “Show me risks and lessons for Road rehabilitation works” after you add the sample project. Common commands work locally. Set `GEMINI_API_KEY` in `.env.local` for flexible phrasing.

Select **Voice input** on Pixie to speak a command. Use **Settings** on Pixie to control spoken replies. The bell lists saved chats. Pixie keeps the current chat until you select another chat or start a new one.
