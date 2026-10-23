import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import type { Database } from "./client";
import { householdMembers, households, user } from "./schema";

/**
 * Who is asking and whose data it is. Shared rows are filtered by `householdId`; `userId` is who created a row (and the
 * only identity that is trusted from the session).
 */
export type Scope = { userId: string; householdId: string };

/**
 * The household a user belongs to, creating their personal one on first use. Safe to call repeatedly and concurrently:
 * `household_members.user_id` is unique, so a race ends with one household and the loser's spare is removed.
 */
export async function ensureHousehold(db: Database, userId: string): Promise<string> {
  const find = async () => {
    const [row] = await db.select({ householdId: householdMembers.householdId }).from(householdMembers).where(eq(householdMembers.userId, userId));
    return row?.householdId ?? null;
  };

  const existing = await find();
  if (existing) return existing;

  const [owner] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId));
  if (!owner) throw new Error("User not found");
  const firstName = owner.name.trim().split(/\s+/)[0] || "My";
  const id = randomUUID();
  await db.insert(households).values({ id, name: `${firstName}'s household`, ownerId: userId });
  await db.insert(householdMembers).values({ householdId: id, userId, role: "owner" }).onConflictDoNothing();

  const winner = (await find())!;
  if (winner !== id) await db.delete(households).where(eq(households.id, id));
  return winner;
}

export async function getScope(db: Database, userId: string): Promise<Scope> {
  return { userId, householdId: await ensureHousehold(db, userId) };
}
