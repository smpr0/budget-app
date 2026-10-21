import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Importing the routers loads @budget/db and @budget/auth, which validate env vars.
    // Nothing connects to this URL: tests use an in-memory PGlite database.
    env: {
      DATABASE_URL: "postgres://postgres:postgres@localhost:5432/postgres",
      BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
      BETTER_AUTH_URL: "http://localhost:3000",
    },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
