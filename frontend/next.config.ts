import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the container image sets NEXT_OUTPUT=standalone (frontend/Dockerfile); other hosts build as before
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  agentRules: false, // do not write AGENTS.md into the folder on `next dev`
  cacheComponents: true,
  partialPrefetching: true,
  // Home became Portfolio, and the workspace chats and Search moved to Search and Chat.
  // New plans are off for now, so the form's address opens the plan analysis. Old links still land there.
  async redirects() {
    return [
      { source: "/workspace", has: [{ type: "query", key: "view", value: "home" }], destination: "/portfolio", permanent: false },
      { source: "/workspace/home", destination: "/portfolio", permanent: false },
      { source: "/portfolio/tracked", destination: "/portfolio/ttl", permanent: false },
      { source: "/workspace", has: [{ type: "query", key: "view", value: "chats" }], destination: "/assistant", permanent: false },
      { source: "/search", destination: "/assistant", permanent: false },
      { source: "/plans/new", destination: "/plans", permanent: false },
      // Hidden for now, with their code kept: search, the simulation sandbox and extensions. To show one again, remove its
      // line here and put its link back (chat-sidebar.tsx for search, workspace-menu.tsx for the others).
      { source: "/assistant/search", destination: "/assistant", permanent: false },
      { source: "/sandbox/:path*", destination: "/my-workspace", permanent: false },
      { source: "/extensions/:path*", destination: "/my-workspace", permanent: false },
    ];
  },
};

export default nextConfig;
