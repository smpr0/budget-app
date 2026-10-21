import { fileURLToPath } from "node:url";

// For scripts run outside Next.js (migrations, drizzle-kit): load the repo-root .env.local.
try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env.local", import.meta.url)));
} catch {
  // No file: rely on the real environment (CI, production).
}
