import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { type Database, ensureHousehold, schema } from "@budget/db";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { createOutbox, type EmailSender } from "@budget/email";
import { TRPCError } from "@trpc/server";

import type { PlaidConfig } from "./plaid";
import type { Reauth } from "./reauth";
import { createCaller } from "./root";

/** A fresh in-memory Postgres with every real migration applied. */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../../db/drizzle", import.meta.url)),
  });
  // The routers only use query-builder methods shared by both Drizzle drivers.
  return db as unknown as Database;
}

/** `isAnonymous` makes it a demo user, like "Try the demo" does. */
export async function createUser(db: Database, name = "Test User", isAnonymous = false) {
  const id = randomUUID();
  await db.insert(schema.user).values({ id, name, email: `${id}@example.test`, isAnonymous });
  // Like sign-up: every user starts in a household of their own.
  const householdId = await ensureHousehold(db, id);
  return { id, name, email: `${id}@example.test`, householdId, isAnonymous };
}

/** A tRPC caller acting as the given user (or signed out when `user` is null). */
export function callerFor(
  db: Database,
  user: { id: string; name: string; email: string; isAnonymous?: boolean } | null,
  plaid: PlaidConfig | null = null,
  reauth: Reauth = fakeReauth,
  email: EmailSender = createOutbox(),
) {
  const now = new Date();
  const session = user
    ? {
        user: { ...user, isAnonymous: user.isAnonymous ?? false, emailVerified: true, image: null, twoFactorEnabled: false, createdAt: now, updatedAt: now },
        session: {
          id: randomUUID(),
          userId: user.id,
          token: randomUUID(),
          expiresAt: new Date(now.getTime() + 3_600_000),
          createdAt: now,
          updatedAt: now,
          ipAddress: null,
          userAgent: null,
        },
      }
    : null;
  return createCaller({ db, session, plaid, reauth, email });
}

/** The password every test user "has": anything else is refused, like the real check. */
export const TEST_PASSWORD = "correct-horse-battery";

const fakeReauth: Reauth = async ({ password }) => {
  if (password !== TEST_PASSWORD) throw new TRPCError({ code: "FORBIDDEN", message: "That password isn't right." });
};
