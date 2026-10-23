import { addMonths, budgetProgress, MAX_ROLLOVER_MONTHS, monthEndDate, monthOf, toUtcDateString, type BudgetEntry } from "@budget/core";
import { and, asc, budgets, categories, categoryGroups, eq, hasCategories, seedDefaultCategories } from "@budget/db";
import { budgetClearInput, budgetMonthInput, budgetSetInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { computeGoals } from "../goals";
import { categoryMonthlyTotals, countHiddenAccounts } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

/** Budgets are stored against the first day of their month. */
const monthStart = (month: string) => `${month}-01`;

export const budgetRouter = createTRPCRouter({
  /**
   * Everything the budget page shows for one month: each expense category's budget, rollover, spending and what is
   * left, grouped like the categories, plus totals. Spending is counted per category (split parts under their own
   * category), and transfers never count.
   */
  month: protectedProcedure.input(budgetMonthInput).query(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    if (!(await hasCategories(ctx.db, householdId))) await seedDefaultCategories(ctx.db, ctx.scope);

    const [categoryRows, budgetRows, totals] = await Promise.all([
      ctx.db
        .select({
          id: categories.id,
          name: categories.name,
          groupId: categoryGroups.id,
          groupName: categoryGroups.name,
          kind: categoryGroups.kind,
          groupOrder: categoryGroups.sortOrder,
        })
        .from(categories)
        .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
        .where(eq(categories.householdId, householdId))
        .orderBy(asc(categoryGroups.sortOrder), asc(categoryGroups.name), asc(categories.name)),
      ctx.db.select().from(budgets).where(eq(budgets.householdId, householdId)),
      categoryMonthlyTotals(ctx.db, ctx.scope, {
        from: monthStart(addMonths(input.month, -MAX_ROLLOVER_MONTHS)),
        to: monthEndDate(input.month),
      }),
    ]);

    const entriesByCategory = new Map<string, BudgetEntry[]>();
    for (const row of budgetRows) {
      const list = entriesByCategory.get(row.categoryId) ?? [];
      list.push({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover });
      entriesByCategory.set(row.categoryId, list);
    }
    // Spending is the negative of the signed totals.
    const spentByCategory = new Map<string | null, Record<string, number>>();
    for (const row of totals) {
      const months = spentByCategory.get(row.categoryId) ?? {};
      months[row.month] = (months[row.month] ?? 0) - row.totalCents;
      spentByCategory.set(row.categoryId, months);
    }

    let budgetedCents = 0;
    let spentCents = 0;
    let unbudgetedSpentCents = 0;
    let incomeCents = 0;

    const groups = new Map<string, { id: string; name: string; categories: unknown[] }>();
    for (const category of categoryRows) {
      const monthSpent = spentByCategory.get(category.id) ?? {};
      if (category.kind === "income") {
        incomeCents += -(monthSpent[input.month] ?? 0);
        continue;
      }
      if (category.kind !== "expense") continue;

      const progress = budgetProgress(entriesByCategory.get(category.id) ?? [], monthSpent, input.month);
      if (progress) {
        budgetedCents += progress.availableCents;
        spentCents += progress.spentCents;
      } else {
        unbudgetedSpentCents += monthSpent[input.month] ?? 0;
      }

      const group = groups.get(category.groupId) ?? { id: category.groupId, name: category.groupName, categories: [] };
      group.categories.push({
        categoryId: category.id,
        name: category.name,
        spentCents: monthSpent[input.month] ?? 0,
        progress,
        /** True if the budget was changed in exactly this month (so it can be cleared back to the earlier one). */
        setThisMonth: (entriesByCategory.get(category.id) ?? []).some((entry) => entry.month === input.month),
      });
      groups.set(category.groupId, group);
    }
    unbudgetedSpentCents += (spentByCategory.get(null)?.[input.month] ?? 0);

    // Money set aside for goals: each active goal's planned (or needed) monthly amount, for the months it is running
    // (from the month it was created to the month of its target date).
    const goalLines = (await computeGoals({ db: ctx.db, scope: ctx.scope, today: toUtcDateString(new Date()), includeArchived: false }))
      .filter(
        (goal) =>
          goal.status === "active" &&
          goal.budgetCents > 0 &&
          monthOf(toUtcDateString(goal.createdAt)) <= input.month &&
          (goal.targetDate === null || input.month <= monthOf(goal.targetDate)),
      )
      .map((goal) => ({ id: goal.id, name: goal.name, amountCents: goal.budgetCents }));
    const goalsCents = goalLines.reduce((sum, line) => sum + line.amountCents, 0);

    return {
      month: input.month,
      groups: [...groups.values()] as {
        id: string;
        name: string;
        categories: {
          categoryId: string;
          name: string;
          spentCents: number;
          progress: ReturnType<typeof budgetProgress>;
          setThisMonth: boolean;
        }[];
      }[],
      /** Sum of what is available (budget plus rollover) across budgeted categories. */
      budgetedCents,
      /** Spending in budgeted categories. */
      spentCents,
      remainingCents: budgetedCents - spentCents,
      /** What the goals set aside this month, one line per goal. */
      goals: goalLines,
      goalsCents,
      /** What is left once the budgets' remainder and the goals' share are both taken out (can be negative). */
      leftCents: budgetedCents - spentCents - goalsCents,
      /** Spending in categories with no budget, including uncategorized. */
      unbudgetedSpentCents,
      incomeCents,
      /** Other people's private accounts, left out of the spending above. */
      hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope),
    };
  }),

  /** Sets a category's budget from `month` onward. Only expense categories can be budgeted. */
  set: protectedProcedure.input(budgetSetInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    const [category] = await ctx.db
      .select({ id: categories.id, kind: categoryGroups.kind })
      .from(categories)
      .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(eq(categories.id, input.categoryId), eq(categories.householdId, householdId)));
    if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
    if (category.kind !== "expense") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Only expense categories can have a budget" });
    }

    const values = { userId, householdId, categoryId: input.categoryId, month: monthStart(input.month), amountCents: input.amountCents, rollover: input.rollover };
    const [row] = await ctx.db
      .insert(budgets)
      .values(values)
      .onConflictDoUpdate({
        target: [budgets.householdId, budgets.categoryId, budgets.month],
        set: { amountCents: input.amountCents, rollover: input.rollover },
      })
      .returning();
    return row!;
  }),

  /** Removes the change set in `month`; the category goes back to its earlier budget (or none). */
  clear: protectedProcedure.input(budgetClearInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(budgets)
      .where(
        and(
          eq(budgets.householdId, ctx.scope.householdId),
          eq(budgets.categoryId, input.categoryId),
          eq(budgets.month, monthStart(input.month)),
        ),
      )
      .returning({ id: budgets.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "No budget was set for that month" });
    return { count: deleted.length };
  }),
});
