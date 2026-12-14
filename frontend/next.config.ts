import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the container image sets NEXT_OUTPUT=standalone (frontend/Dockerfile); other hosts build as before
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
