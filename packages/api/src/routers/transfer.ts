import { randomUUID } from "node:crypto";

import { transferLegNames } from "@budget/core";
import {
  accounts,
  and,
  categories,
  categoryGroups,
  eq,
  hasCategories,
  inArray,
  seedDefaultCategories,
  sql,
  transactions,
} from "@budget/db";
import { transferInput, transferUpdateInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "../trpc";

/**
 * A transfer is two ordinary transactions (money out of one account, the same amount into another)
 * that share a `transferId`. Transfers never count as spending or income.
 */
export const transferRouter = createTRPCRouter({
  create: protectedProcedure.input(transferInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;

    const owned = await ctx.db
      .select({ id: accounts.id, name: accounts.name })
      .from(accounts)
      .where(and(eq(accounts.householdId, householdId), inArray(accounts.id, [input.fromAccountId, input.toAccountId])));
    const from = owned.find((account) => account.id === input.fromAccountId);
    const to = owned.find((account) => account.id === input.toAccountId);
    if (!from || !to) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });

    if (!(await hasCategories(ctx.db, householdId))) await seedDefaultCategories(ctx.db, ctx.scope);
    const [transferCategory] = await ctx.db
      .select({ id: categories.id })
      .from(categories)
      .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(eq(categories.householdId, householdId), eq(categoryGroups.kind, "transfer")))
      .orderBy(categories.createdAt)
      .limit(1);

    const transferId = randomUUID();
    const names = transferLegNames(from.name, to.name);
    const shared = { userId, householdId, transferId, date: input.date, notes: input.notes, categoryId: transferCategory?.id ?? null };
    await ctx.db.insert(transactions).values([
      { ...shared, accountId: from.id, amountCents: -input.amountCents, merchant: names.out },
      { ...shared, accountId: to.id, amountCents: input.amountCents, merchant: names.in },
    ]);
    return { transferId };
  }),

  /** Changes the amount, date and notes of both legs at once. */
  update: protectedProcedure.input(transferUpdateInput).mutation(async ({ ctx, input }) => {
    const updated = await ctx.db
      .update(transactions)
      .set({
        date: input.date,
        notes: input.notes,
        amountCents: sql`case when ${transactions.amountCents} < 0 then ${-input.amountCents}::bigint else ${input.amountCents}::bigint end`,
      })
      .where(and(eq(transactions.transferId, input.transferId), eq(transactions.householdId, ctx.scope.householdId)))
      .returning({ id: transactions.id });
    if (updated.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
    return { transferId: input.transferId };
  }),

  delete: protectedProcedure.input(z.object({ transferId: z.string().min(1).max(64) })).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(transactions)
      .where(and(eq(transactions.transferId, input.transferId), eq(transactions.householdId, ctx.scope.householdId)))
      .returning({ id: transactions.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
    return { transferId: input.transferId };
  }),
});
