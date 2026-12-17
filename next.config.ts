import path from "node:path";
import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  // Every ForgeFit screen is per-request (Better Auth session + live SQLite
  // data), so the previous (non-Cache-Components) rendering model is used
  // deliberately for this local demo. See docs/TECHNICAL_RISKS.md.
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    root: path.resolve(process.cwd()),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
