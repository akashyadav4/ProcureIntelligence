import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Hide the "N" developer indicator shown in the corner while running `npm run dev` (errors still appear).
  devIndicators: false,
};

export default nextConfig;
