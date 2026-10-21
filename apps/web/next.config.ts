import type { NextConfig } from "next";

// Env vars come from the repo-root .env.local via `pnpm with-env` (see package.json).
const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@budget/api", "@budget/auth", "@budget/core", "@budget/db", "@budget/validators"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
