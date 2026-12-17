import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the container image sets NEXT_OUTPUT=standalone (frontend/Dockerfile); other hosts build as before
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Home moved from /workspace?view=home to /workspace/home; old links still land there.
  async redirects() {
    return [{ source: "/workspace", has: [{ type: "query", key: "view", value: "home" }], destination: "/workspace/home", permanent: false }];
  },
};

export default nextConfig;
