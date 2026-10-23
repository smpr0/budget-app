import {
  categories,
  categoryGroups,
  hasCategories,
  and,
  asc,
  eq,
  seedDefaultCategories,
} from "@budget/db";
import { categoryInput, idInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { createTRPCRouter, protectedProcedure } from "../trpc";

export const categoryRouter = createTRPCRouter({
  /** Category groups with their categories. Seeds the defaults for users who have none yet. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const { householdId } = ctx.scope;
    if (!(await hasCategories(ctx.db, householdId))) await seedDefaultCategories(ctx.db, ctx.scope);

    const [groups, items] = await Promise.all([
      ctx.db
        .select()
        .from(categoryGroups)
        .where(eq(categoryGroups.householdId, householdId))
        .orderBy(asc(categoryGroups.sortOrder), asc(categoryGroups.name)),
      ctx.db.select().from(categories).where(eq(categories.householdId, householdId)).orderBy(asc(categories.name)),
    ]);

    return groups.map((group) => ({
      ...group,
      categories: items.filter((category) => category.groupId === group.id),
    }));
  }),

  create: protectedProcedure.input(categoryInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;

    const [group] = await ctx.db
      .select({ id: categoryGroups.id })
      .from(categoryGroups)
      .where(and(eq(categoryGroups.id, input.groupId), eq(categoryGroups.householdId, householdId)));
    if (!group) throw new TRPCError({ code: "NOT_FOUND", message: "Category group not found" });

    const [category] = await ctx.db
      .insert(categories)
      .values({ userId, householdId, groupId: group.id, name: input.name })
      .onConflictDoNothing()
      .returning();
    if (!category) throw new TRPCError({ code: "CONFLICT", message: "You already have a category with that name" });
    return category;
  }),

  /** Transactions in the deleted category become uncategorized. */
  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(categories)
      .where(and(eq(categories.id, input.id), eq(categories.householdId, ctx.scope.householdId)))
      .returning({ id: categories.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
    return { id: input.id };
  }),
});
