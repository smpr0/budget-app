import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The auth integration test runs the real Better Auth Expo client with its phone-only imports replaced by
    // stand-ins (vi.mock). That only works for packages Vitest processes itself instead of loading natively.
    server: { deps: { inline: ["@better-auth/expo"] } },
    testTimeout: 30_000,
  },
});
