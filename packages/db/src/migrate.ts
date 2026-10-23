import "./load-env";

import { fileURLToPath } from "node:url";

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { env } from "./env";

const client = postgres(env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL, { max: 1 });

await migrate(drizzle({ client }), {
  migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
});
await client.end();

console.log("Migrations applied.");
