import { accounts, and, categories, eq, type Database } from "@budget/db";
import { TRPCError } from "@trpc/server";

/** An account id from the client is only usable if the signed-in user owns it. Null means "no account". */
export async function assertOwnsAccount(db: Database, householdId: string, accountId: string | null) {
  if (accountId === null) return;
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.householdId, householdId)));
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
