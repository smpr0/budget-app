import { goalProgress } from "@budget/core";
import { accounts, and, eq, goalAccounts, goals, sql } from "@budget/db";
import { accountInput, accountPrivateInput, accountUpdateInput, idInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { roleOf } from "../households";
import { listAccountsWithBalances, visibleAccount } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

export const accountRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) => listAccountsWithBalances(ctx.db, ctx.scope)),

  create: protectedProcedure.input(accountInput).mutation(async ({ ctx, input }) => {
    const [account] = await ctx.db
      .insert(accounts)
      .values({ ...input, userId: ctx.scope.userId, householdId: ctx.scope.householdId })
      .returning();
    return account!;
  }),

  update: protectedProcedure.input(accountUpdateInput).mutation(async ({ ctx, input }) => {
    const { id, ...values } = input;
    const [account] = await ctx.db
      .update(accounts)
      .set(values)
      .where(and(eq(accounts.id, id), visibleAccount(ctx.scope)))
      .returning();
    if (!account) throw new TRPCError({ code: "NOT_FOUND" });
    return account;
  }),

  /** Hides an account from the other people in the household (or shows it again). Only its owner can change this. */
  setPrivate: protectedProcedure.input(accountPrivateInput).mutation(async ({ ctx, input }) => {
    const [account] = await ctx.db
      .update(accounts)
      .set({ isPrivate: input.isPrivate })
      .where(and(eq(accounts.id, input.id), eq(accounts.userId, ctx.scope.userId), eq(accounts.householdId, ctx.scope.householdId)))
      .returning();
    if (!account) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found (only its owner can change this)" });
    return account;
  }),

  /**
   * Deletes the account and, by cascade, all of its transactions. A goal that counted part of the account keeps what it
   * had: that share of the balance moves into the goal's own saved amount first, so its progress doesn't drop.
   */
  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;

    const { items } = await listAccountsWithBalances(ctx.db, ctx.scope);
    const account = items.find((item) => item.id === input.id);
    if (!account) throw new TRPCError({ code: "NOT_FOUND" });
    if (!account.isMine && (await roleOf(ctx.db, ctx.scope.userId)) !== "owner") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Only the account's owner or the household owner can delete it." });
    }
    const links = await ctx.db
      .select({ goalId: goalAccounts.goalId, shareBps: goalAccounts.shareBps })
      .from(goalAccounts)
      .where(and(eq(goalAccounts.accountId, input.id), eq(goalAccounts.householdId, householdId)));

    await ctx.db.delete(accounts).where(and(eq(accounts.id, input.id), eq(accounts.householdId, householdId)));

    // Done after the delete: if this step failed the goal would merely lose that share, never count it twice.
    for (const link of links) {
      const kept = goalProgress(0, [{ balanceCents: account.balanceCents, shareBps: link.shareBps }]);
      if (kept > 0) {
        await ctx.db
          .update(goals)
          .set({ manualCents: sql`${goals.manualCents} + ${kept}` })
          .where(and(eq(goals.id, link.goalId), eq(goals.householdId, householdId)));
      }
    }
    return { id: input.id };
  }),
});
