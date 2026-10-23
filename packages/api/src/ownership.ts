import { accounts, and, categories, eq, type Database, type Scope } from "@budget/db";
import { TRPCError } from "@trpc/server";

import { visibleAccount } from "./queries";

/**
 * An account id from the client is only usable if it is in the signed-in user's household and they may see it (another
 * member's private account counts as not found). Null means "no account".
 */
export async function assertOwnsAccount(db: Database, scope: Scope, accountId: string | null) {
  if (accountId === null) return;
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), visibleAccount(scope)));
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });
}

/** The same check for a category id. */
export async function assertOwnsCategory(db: Database, householdId: string, categoryId: string | null) {
  if (categoryId === null) return;
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.householdId, householdId)));
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
}
