import { categories, and, eq, inArray, rules, transactions, isNull, sql, type Database } from "@budget/db";
import { idInput, ruleInput, ruleReorderInput, ruleUpdateInput, type RuleInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { categoryFromRules, hasSplits, inVisibleAccount, loadRules } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

async function assertCategoryOwned(db: Database, householdId: string, categoryId: string) {
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.householdId, householdId)));
  if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
}

const fields = (input: RuleInput) => ({
  merchantMatch: input.merchantMatch,
  merchantValue: input.merchantValue,
  direction: input.direction,
  minAmountCents: input.minAmountCents,
  maxAmountCents: input.maxAmountCents,
  categoryId: input.categoryId,
});

export const ruleRouter = createTRPCRouter({
  /** In priority order, with the category's name for display. */
  list: protectedProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: rules.id,
        merchantMatch: rules.merchantMatch,
        merchantValue: rules.merchantValue,
        direction: rules.direction,
        minAmountCents: rules.minAmountCents,
        maxAmountCents: rules.maxAmountCents,
        categoryId: rules.categoryId,
        categoryName: categories.name,
      })
      .from(rules)
      .innerJoin(categories, eq(categories.id, rules.categoryId))
      .where(eq(rules.householdId, ctx.scope.householdId))
      .orderBy(rules.sortOrder, rules.createdAt, rules.id),
  ),

  /** New rules go to the end of the list (lowest priority). */
  create: protectedProcedure.input(ruleInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    await assertCategoryOwned(ctx.db, householdId, input.categoryId);
    const [row] = await ctx.db
      .select({ next: sql<number>`coalesce(max(${rules.sortOrder}), -1) + 1` })
      .from(rules)
      .where(eq(rules.householdId, householdId));
    const [rule] = await ctx.db
      .insert(rules)
      .values({ ...fields(input), userId, householdId, sortOrder: Number(row!.next) })
      .returning();
    return rule!;
  }),

  update: protectedProcedure.input(ruleUpdateInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    await assertCategoryOwned(ctx.db, householdId, input.categoryId);
    const [rule] = await ctx.db
      .update(rules)
      .set(fields(input))
      .where(and(eq(rules.id, input.id), eq(rules.householdId, householdId)))
      .returning();
    if (!rule) throw new TRPCError({ code: "NOT_FOUND" });
    return rule;
  }),

  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(rules)
      .where(and(eq(rules.id, input.id), eq(rules.householdId, ctx.scope.householdId)))
      .returning({ id: rules.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
    return { id: input.id };
  }),

  /** `ids` must be exactly the user's rules, in the new order. */
  reorder: protectedProcedure.input(ruleReorderInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    const existing = await ctx.db.select({ id: rules.id }).from(rules).where(eq(rules.householdId, householdId));
    const sameSet =
      new Set(input.ids).size === input.ids.length &&
      input.ids.length === existing.length &&
      existing.every((rule) => input.ids.includes(rule.id));
    if (!sameSet) throw new TRPCError({ code: "BAD_REQUEST", message: "Reorder must include every rule exactly once" });
    for (const [index, id] of input.ids.entries()) {
      await ctx.db
        .update(rules)
        .set({ sortOrder: index })
        .where(and(eq(rules.id, id), eq(rules.householdId, householdId)));
    }
    return { count: input.ids.length };
  }),

  /** Categorizes the user's uncategorized transactions with the current rules. Never overwrites a category. */
  applyToUncategorized: protectedProcedure.mutation(async ({ ctx }) => {
    const { householdId } = ctx.scope;
    const userRules = await loadRules(ctx.db, householdId);
    if (userRules.length === 0) return { count: 0 };

    const uncategorized = await ctx.db
      .select({ id: transactions.id, merchant: transactions.merchant, amountCents: transactions.amountCents })
      .from(transactions)
      .where(
        and(eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope), isNull(transactions.categoryId), isNull(transactions.transferId), sql`not ${hasSplits}`),
      );

    const byCategory = new Map<string, string[]>();
    for (const tx of uncategorized) {
      const categoryId = categoryFromRules(userRules, tx);
      if (categoryId) byCategory.set(categoryId, [...(byCategory.get(categoryId) ?? []), tx.id]);
    }

    let count = 0;
    for (const [categoryId, ids] of byCategory) {
      for (let i = 0; i < ids.length; i += 500) {
        const updated = await ctx.db
          .update(transactions)
          .set({ categoryId })
          .where(
            and(
              eq(transactions.householdId, householdId),
              inVisibleAccount(ctx.scope),
              isNull(transactions.categoryId),
              inArray(transactions.id, ids.slice(i, i + 500)),
            ),
          )
          .returning({ id: transactions.id });
        count += updated.length;
      }
    }
    return { count };
  }),
});
