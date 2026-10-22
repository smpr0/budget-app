import { goalProgress } from "@budget/core";
import { accounts, and, eq, goalAccounts, goals, sql } from "@budget/db";
import { accountInput, accountUpdateInput, idInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { listAccountsWithBalances } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

export const accountRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) => listAccountsWithBalances(ctx.db, ctx.session.user.id)),

  create: protectedProcedure.input(accountInput).mutation(async ({ ctx, input }) => {
    const [account] = await ctx.db
      .insert(accounts)
      .values({ ...input, userId: ctx.session.user.id })
      .returning();
    return account!;
  }),

  update: protectedProcedure.input(accountUpdateInput).mutation(async ({ ctx, input }) => {
    const { id, ...values } = input;
    const [account] = await ctx.db
      .update(accounts)
      .set(values)
      .where(and(eq(accounts.id, id), eq(accounts.userId, ctx.session.user.id)))
      .returning();
    if (!account) throw new TRPCError({ code: "NOT_FOUND" });
    return account;
  }),

  /**
   * Deletes the account and, by cascade, all of its transactions. A goal that counted part of the account keeps what it
   * had: that share of the balance moves into the goal's own saved amount first, so its progress doesn't drop.
   */
  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;

    const { items } = await listAccountsWithBalances(ctx.db, userId);
    const account = items.find((item) => item.id === input.id);
    if (!account) throw new TRPCError({ code: "NOT_FOUND" });
    const links = await ctx.db
      .select({ goalId: goalAccounts.goalId, shareBps: goalAccounts.shareBps })
      .from(goalAccounts)
      .where(and(eq(goalAccounts.accountId, input.id), eq(goalAccounts.userId, userId)));

    await ctx.db.delete(accounts).where(and(eq(accounts.id, input.id), eq(accounts.userId, userId)));

    // Done after the delete: if this step failed the goal would merely lose that share, never count it twice.
    for (const link of links) {
      const kept = goalProgress(0, [{ balanceCents: account.balanceCents, shareBps: link.shareBps }]);
      if (kept > 0) {
        await ctx.db
          .update(goals)
          .set({ manualCents: sql`${goals.manualCents} + ${kept}` })
          .where(and(eq(goals.id, link.goalId), eq(goals.userId, userId)));
      }
    }
    return { id: input.id };
  }),
});
