import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV !== "production";

/**
 * What a page may load. Everything comes from this site except Plaid Link (a script and frames from plaid.com, which
 * then talks to plaid.com). `'unsafe-inline'` stays for scripts and styles because Next.js writes small inline
 * scripts and styles itself; a per-request nonce would be stricter but turns off static rendering, so it is a later
 * step (see docs/SECURITY.md). `'unsafe-eval'` and the local websocket are development-only (hot reload).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://cdn.plaid.com${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.plaid.com",
  "font-src 'self' data:",
  `connect-src 'self' https://*.plaid.com${isDevelopment ? " ws://localhost:* http://localhost:*" : ""}`,
  "frame-src https://*.plaid.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Only over HTTPS in production: browsers ignore it on plain http, and a sticky rule on localhost helps nobody.
  ...(isDevelopment ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

// Env vars come from the repo-root .env.local via `pnpm with-env` (see package.json).
const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@budget/api", "@budget/auth", "@budget/core", "@budget/db", "@budget/email", "@budget/validators"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // Don't announce the framework in a response header.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
