import { DEMO_LIFETIME_MS } from "@budget/core";
import { and, eq, lt } from "drizzle-orm";

import type { Database } from "./client";
import { user } from "./schema";

/**
 * Deletes demo users ("Try the demo" visitors, `user.is_anonymous`) older than a day. Their household and everything in
 * it goes with them: every table cascades from the user. Returns how many were deleted.
 */
export async function deleteExpiredDemoUsers(db: Database, now: Date): Promise<number> {
  const deleted = await db
    .delete(user)
    .where(and(eq(user.isAnonymous, true), lt(user.createdAt, new Date(now.getTime() - DEMO_LIFETIME_MS))))
    .returning({ id: user.id });
  return deleted.length;
}
