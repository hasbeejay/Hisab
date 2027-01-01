import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Playwright builds into its own directory so it never fights a running dev server.
  distDir: process.env.HISAB_DIST_DIR || ".next",
};

export default nextConfig;
