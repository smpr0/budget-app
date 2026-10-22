import "./load-env";

import { spawn } from "node:child_process";

// `pnpm dev` runs this. Local development defaults to PGlite (an in-process Postgres, served on port 5433). If
// DATABASE_URL points anywhere else (for example a Postgres installed on this computer), that database is used
// instead and there is nothing to start.
const PGLITE_PORT = "5433";

const url = new URL(process.env.DATABASE_URL ?? `postgres://postgres:postgres@localhost:${PGLITE_PORT}/postgres`);

if (url.port !== PGLITE_PORT) {
  // Host and port only: the connection string contains a password.
  console.log(`DATABASE_URL points at ${url.hostname}:${url.port || "5432"}, so the local PGlite server is not started.`);
  process.exit(0);
}

const server = spawn("pglite-server", ["--db=../../.data/pglite", `--port=${PGLITE_PORT}`, "--max-connections=10"], {
  stdio: "inherit",
  shell: true,
});
server.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill(signal));
