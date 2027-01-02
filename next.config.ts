import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/:old(recover|reset)",
        destination: "/login",
        permanent: false,
      },
      { source: "/demo/:path*", destination: "/", permanent: true },
    ];
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Content-Security-Policy",
            value:
              "base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; worker-src 'self' blob:",
          },
        ],
      },
      ...["/sw.js", "/manifest.webmanifest", "/offline.html"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      })),
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
  // Playwright builds into its own directory so it never fights a running dev server.
  distDir: process.env.HISAB_DIST_DIR || ".next",
};

export default nextConfig;
