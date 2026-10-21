import { accounts, and, eq } from "@budget/db";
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

  /** Deletes the account and, by cascade, all of its transactions. */
  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(accounts)
      .where(and(eq(accounts.id, input.id), eq(accounts.userId, ctx.session.user.id)))
      .returning({ id: accounts.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
    return { id: input.id };
  }),
});
