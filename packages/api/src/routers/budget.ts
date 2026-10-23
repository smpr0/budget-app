import {
  actualSeries,
  budgetWrites,
  entryInEffect,
  FLEX_BUCKET_LABELS,
  FLEX_BUCKETS,
  monthEndDate,
  monthOf,
  monthRange,
  monthsOfYear,
  plannedSeries,
  suggestPlan,
  sumByYear,
  toUtcDateString,
  yearsOfDecade,
  historyMonths,
  type BudgetEntry,
  type BudgetWrite,
  type PlanCategoryInput,
} from "@budget/core";
import { and, budgetSettings, budgets, categories, categoryFlexBuckets, categoryGroups, eq, flexBudgets, gte, inArray, type Database } from "@budget/db";
import {
  budgetApplyInput,
  budgetClearInput,
  budgetMonthInput,
  budgetPeriodInput,
  budgetRecalculateInput,
  budgetSetInput,
  budgetSettingsInput,
  flexBucketInput,
  flexBudgetSetInput,
} from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { type BudgetData, loadBudgetData, loadBudgetSettings, monthStart, planFor, rolloverRange } from "../budget-data";
import { computeGoals } from "../goals";
import { inTransaction } from "../households";
import { countHiddenAccounts } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

type Ctx = { db: Database; scope: { userId: string; householdId: string } };

/** Money set aside for goals: each active goal's monthly amount, for the months it is running. */
async function goalLinesFor(ctx: Ctx, month: string) {
  return (await computeGoals({ db: ctx.db, scope: ctx.scope, today: toUtcDateString(new Date()), includeArchived: false }))
    .filter(
      (goal) =>
        goal.status === "active" &&
        goal.budgetCents > 0 &&
        monthOf(toUtcDateString(goal.createdAt)) <= month &&
        (goal.targetDate === null || month <= monthOf(goal.targetDate)),
    )
    .map((goal) => ({ id: goal.id, name: goal.name, amountCents: goal.budgetCents }));
}

/** An income or expense category of the household, or a NOT_FOUND / BAD_REQUEST error. */
async function budgetableCategory(db: Database, householdId: string, categoryId: string) {
  const [category] = await db
    .select({ id: categories.id, kind: categoryGroups.kind })
    .from(categories)
    .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .where(and(eq(categories.id, categoryId), eq(categories.householdId, householdId)));
  if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
  if (category.kind !== "income" && category.kind !== "expense") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Only income and expense categories can have a budget" });
  }
  return { id: category.id, kind: category.kind };
}

async function writeCategoryBudgets(db: Database, scope: Ctx["scope"], categoryId: string, writes: BudgetWrite[]) {
  for (const write of writes) {
    await db
      .insert(budgets)
      .values({ userId: scope.userId, householdId: scope.householdId, categoryId, month: monthStart(write.month), amountCents: write.amountCents, rollover: write.rollover })
      .onConflictDoUpdate({
        target: [budgets.householdId, budgets.categoryId, budgets.month],
        set: { amountCents: write.amountCents, rollover: write.rollover },
      });
  }
}

async function writeFlexBudgets(db: Database, scope: Ctx["scope"], writes: BudgetWrite[]) {
  for (const write of writes) {
    await db
      .insert(flexBudgets)
      .values({ userId: scope.userId, householdId: scope.householdId, month: monthStart(write.month), amountCents: write.amountCents, rollover: write.rollover })
      .onConflictDoUpdate({
        target: [flexBudgets.householdId, flexBudgets.month],
        set: { amountCents: write.amountCents, rollover: write.rollover },
      });
  }
}

async function setBucket(db: Database, scope: Ctx["scope"], categoryId: string, bucket: (typeof FLEX_BUCKETS)[number]) {
  await db
    .insert(categoryFlexBuckets)
    .values({ userId: scope.userId, householdId: scope.householdId, categoryId, bucket })
    .onConflictDoUpdate({ target: [categoryFlexBuckets.householdId, categoryFlexBuckets.categoryId], set: { bucket } });
}

/** Rows for one category group's header and body, in display order. */
function groupsOf(data: BudgetData) {
  const groups = new Map<string, { id: string; name: string; kind: "income" | "expense"; categories: BudgetData["categories"] }>();
  for (const category of data.categories) {
    const group = groups.get(category.groupId) ?? { id: category.groupId, name: category.groupName, kind: category.kind, categories: [] };
    group.categories.push(category);
    groups.set(category.groupId, group);
  }
  return [...groups.values()];
}

export const budgetRouter = createTRPCRouter({
  /** How this household budgets: Flex or Category, and what an edit applies to by default. */
  settings: protectedProcedure.query(({ ctx }) => loadBudgetSettings(ctx.db, ctx.scope.householdId)),

  updateSettings: protectedProcedure.input(budgetSettingsInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    await ctx.db
      .insert(budgetSettings)
      .values({ userId, householdId, system: input.system, defaultScope: input.defaultScope })
      .onConflictDoUpdate({ target: budgetSettings.householdId, set: { system: input.system, defaultScope: input.defaultScope, updatedAt: new Date() } });
    return input;
  }),

  /**
   * Everything the Budget page shows for one month: income and expense groups with each category's planned, actual and
   * remaining amounts, the flex buckets and flexible number, and totals. Spending counts per category (split parts under
   * their own category) and transfers never count.
   */
  plan: protectedProcedure.input(budgetMonthInput).query(async ({ ctx, input }) => {
    const data = await loadBudgetData(ctx.db, ctx.scope, rolloverRange(input.month));
    const plan = planFor(data, input.month);
    const rowOf = new Map(plan.rows.map((row) => [row.categoryId, row]));
    const groups = groupsOf(data).map((group) => ({
      id: group.id,
      name: group.name,
      kind: group.kind,
      totals: plan.groups[group.id]!,
      categories: group.categories.map((category) => ({ ...rowOf.get(category.id)!, name: category.name })),
    }));
    const goals = await goalLinesFor(ctx, input.month);
    return {
      month: input.month,
      system: data.settings.system,
      defaultScope: data.settings.defaultScope,
      groups,
      flex: plan.flex,
      buckets: plan.buckets,
      income: plan.income,
      expenses: plan.expenses,
      leftToBudgetCents: plan.leftToBudgetCents,
      unbudgetedSpentCents: plan.unbudgetedSpentCents,
      /** Money out with no category: it counts in the expense totals but belongs to no group. */
      uncategorizedSpentCents: data.uncategorizedByMonth[input.month] ?? 0,
      goals,
      goalsCents: goals.reduce((sum, line) => sum + line.amountCents, 0),
      hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope),
    };
  }),

  /**
   * The summary the dashboard widget, goals and the phone app read: expense categories grouped, what is budgeted, spent
   * and left. With a flex budget the flexible number counts as budgeted and covers every flexible category.
   */
  month: protectedProcedure.input(budgetMonthInput).query(async ({ ctx, input }) => {
    const data = await loadBudgetData(ctx.db, ctx.scope, rolloverRange(input.month));
    const plan = planFor(data, input.month);
    const rowOf = new Map(plan.rows.map((row) => [row.categoryId, row]));
    const goals = await goalLinesFor(ctx, input.month);
    const goalsCents = goals.reduce((sum, line) => sum + line.amountCents, 0);

    return {
      month: input.month,
      system: data.settings.system,
      groups: groupsOf(data)
        .filter((group) => group.kind === "expense")
        .map((group) => ({
          id: group.id,
          name: group.name,
          categories: group.categories.map((category) => {
            const row = rowOf.get(category.id)!;
            return {
              categoryId: category.id,
              name: category.name,
              bucket: category.bucket,
              /** True when the category is paid out of the flexible number (flex budgets). */
              inFlexible: row.inFlexible,
              spentCents: row.actualCents,
              progress: row.progress,
              /** True if the budget was changed in exactly this month (so it can be cleared back to the earlier one). */
              setThisMonth: row.setThisMonth,
            };
          }),
        })),
      /** The flexible number (flex budgets), with its own progress. */
      flex: data.settings.system === "flex" ? plan.flex : null,
      /** Sum of what is available (budget plus rollover) across budgeted categories (and the flexible number). */
      budgetedCents: plan.budgetedCents,
      /** Spending the budgets cover. */
      spentCents: plan.budgetedSpentCents,
      remainingCents: plan.budgetedCents - plan.budgetedSpentCents,
      goals,
      goalsCents,
      /** What is left once the budgets' remainder and the goals' share are both taken out (can be negative). */
      leftCents: plan.budgetedCents - plan.budgetedSpentCents - goalsCents,
      /** Spending in categories with no budget, including uncategorized. */
      unbudgetedSpentCents: plan.unbudgetedSpentCents,
      incomeCents: plan.income.actualCents,
      /** Other people's private accounts, left out of the spending above. */
      hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope),
    };
  }),

  /** Year view (12 months) or Decade view (10 years): planned and actual per row, for the selected period. */
  period: protectedProcedure.input(budgetPeriodInput).query(async ({ ctx, input }) => {
    const years = yearsOfDecade(input.month);
    const months = input.view === "year" ? monthsOfYear(input.month) : monthRange(`${years[0]}-01`, `${years[9]}-12`);
    const data = await loadBudgetData(ctx.db, ctx.scope, { from: monthStart(months[0]!), to: monthEndDate(months[months.length - 1]!) });
    const columns = input.view === "year" ? months : years.map(String);

    const cellsOf = (inputs: readonly PlanCategoryInput[], flex = false) => {
      const planned = plannedSeries(flex ? [data.flexEntries] : inputs.map((c) => c.entries), months);
      const actual = actualSeries(inputs.map((c) => c.actualByMonth), months);
      if (input.view === "year") return months.map((_, i) => ({ plannedCents: planned[i]!, actualCents: actual[i]! }));
      const p = sumByYear(months, planned);
      const a = sumByYear(months, actual);
      return columns.map((year) => ({ plannedCents: p[year] ?? 0, actualCents: a[year] ?? 0 }));
    };
    const totalOf = (rows: { cells: { plannedCents: number; actualCents: number }[] }[]) =>
      columns.map((_, i) => ({
        plannedCents: rows.reduce((sum, row) => sum + row.cells[i]!.plannedCents, 0),
        actualCents: rows.reduce((sum, row) => sum + row.cells[i]!.actualCents, 0),
      }));

    const flex = data.settings.system === "flex";
    const byKind = (kind: "income" | "expense") => data.planInputs.filter((c) => c.kind === kind);

    const incomeRows = groupsOf(data)
      .filter((group) => group.kind === "income")
      .map((group) => ({ id: group.id, label: group.name, cells: cellsOf(byKind("income").filter((c) => c.groupId === group.id)) }));

    const expenseRows = flex
      ? FLEX_BUCKETS.map((bucket) => ({
          id: bucket,
          label: FLEX_BUCKET_LABELS[bucket],
          cells: cellsOf(
            byKind("expense").filter((c) => c.bucket === bucket),
            bucket === "flexible",
          ),
        }))
      : groupsOf(data)
          .filter((group) => group.kind === "expense")
          .map((group) => ({ id: group.id, label: group.name, cells: cellsOf(byKind("expense").filter((c) => c.groupId === group.id)) }));

    return {
      view: input.view,
      system: data.settings.system,
      columns,
      sections: [
        { id: "income" as const, label: "Income", rows: incomeRows, totals: totalOf(incomeRows) },
        { id: "expenses" as const, label: "Expenses", rows: expenseRows, totals: totalOf(expenseRows) },
      ],
    };
  }),

  /**
   * Amounts suggested from the household's own history: each category's average over the last full months before
   * `month`, rounded to $5, plus one number for the flexible spending.
   */
  suggestions: protectedProcedure.input(budgetMonthInput).query(async ({ ctx, input }) => {
    const months = historyMonths(input.month);
    const data = await loadBudgetData(ctx.db, ctx.scope, { from: monthStart(months[0]!), to: monthEndDate(months[months.length - 1]!) });
    return { months, ...suggestPlan(data.planInputs, input.month) };
  }),

  /** Sets a category's budget. Income and expense categories can be budgeted; the scope decides how long it lasts. */
  set: protectedProcedure.input(budgetSetInput).mutation(async ({ ctx, input }) => {
    const category = await budgetableCategory(ctx.db, ctx.scope.householdId, input.categoryId);
    const settings = await loadBudgetSettings(ctx.db, ctx.scope.householdId);
    const rows = await ctx.db
      .select({ month: budgets.month, amountCents: budgets.amountCents, rollover: budgets.rollover })
      .from(budgets)
      .where(and(eq(budgets.householdId, ctx.scope.householdId), eq(budgets.categoryId, category.id)));
    const entries: BudgetEntry[] = rows.map((row) => ({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover }));
    const rollover = category.kind === "income" ? false : input.rollover;
    const writes = budgetWrites(entries, input.month, input.amountCents, rollover, input.scope ?? settings.defaultScope);
    await inTransaction(ctx.db, (tx) => writeCategoryBudgets(tx, ctx.scope, category.id, writes));
    return { count: writes.length };
  }),

  /** Sets the flexible number of a flex budget. */
  setFlexible: protectedProcedure.input(flexBudgetSetInput).mutation(async ({ ctx, input }) => {
    const settings = await loadBudgetSettings(ctx.db, ctx.scope.householdId);
    const rows = await ctx.db.select().from(flexBudgets).where(eq(flexBudgets.householdId, ctx.scope.householdId));
    const entries: BudgetEntry[] = rows.map((row) => ({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover }));
    const writes = budgetWrites(entries, input.month, input.amountCents, input.rollover, input.scope ?? settings.defaultScope);
    await inTransaction(ctx.db, (tx) => writeFlexBudgets(tx, ctx.scope, writes));
    return { count: writes.length };
  }),

  /** Moves an expense category to another flex bucket. */
  setBucket: protectedProcedure.input(flexBucketInput).mutation(async ({ ctx, input }) => {
    const category = await budgetableCategory(ctx.db, ctx.scope.householdId, input.categoryId);
    if (category.kind !== "expense") throw new TRPCError({ code: "BAD_REQUEST", message: "Only expense categories have a flex bucket" });
    await setBucket(ctx.db, ctx.scope, category.id, input.bucket);
    return input;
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

  /**
   * Replaces every budget from `month` on with the household's recent averages (categories and the flexible number).
   * Earlier months are kept; rollover choices carry over.
   */
  recalculate: protectedProcedure.input(budgetRecalculateInput).mutation(async ({ ctx, input }) => {
    const months = historyMonths(input.month);
    const data = await loadBudgetData(ctx.db, ctx.scope, { from: monthStart(months[0]!), to: monthEndDate(months[months.length - 1]!) });
    const suggestions = suggestPlan(data.planInputs, input.month);
    const start = monthStart(input.month);
    const { householdId, userId } = ctx.scope;

    await inTransaction(ctx.db, async (tx) => {
      await tx.delete(budgets).where(and(eq(budgets.householdId, householdId), gte(budgets.month, start)));
      await tx.delete(flexBudgets).where(and(eq(flexBudgets.householdId, householdId), gte(flexBudgets.month, start)));
      for (const category of data.categories) {
        const cents = suggestions.byCategory[category.id] ?? 0;
        if (cents <= 0) continue;
        const rollover = category.kind === "expense" ? (entryInEffect(data.entries.get(category.id) ?? [], input.month)?.rollover ?? false) : false;
        await tx.insert(budgets).values({ userId, householdId, categoryId: category.id, month: start, amountCents: cents, rollover });
      }
      if (suggestions.flexibleCents > 0) {
        const rollover = entryInEffect(data.flexEntries, input.month)?.rollover ?? false;
        await tx.insert(flexBudgets).values({ userId, householdId, month: start, amountCents: suggestions.flexibleCents, rollover });
      }
    });
    return { categories: Object.values(suggestions.byCategory).filter((cents) => cents > 0).length, flexibleCents: suggestions.flexibleCents };
  }),

  /** Deletes every budget value (categories and the flexible number). Settings and flex buckets are kept. */
  clearAll: protectedProcedure.mutation(async ({ ctx }) => {
    const { householdId } = ctx.scope;
    return inTransaction(ctx.db, async (tx) => {
      const removed = await tx.delete(budgets).where(eq(budgets.householdId, householdId)).returning({ id: budgets.id });
      const removedFlex = await tx.delete(flexBudgets).where(eq(flexBudgets.householdId, householdId)).returning({ id: flexBudgets.id });
      return { count: removed.length + removedFlex.length };
    });
  }),

  /** Saves the setup walkthrough in one go: the chosen system, buckets, and amounts from `month` on. */
  saveSetup: protectedProcedure.input(budgetApplyInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    const ids = [...new Set([...input.categories.map((c) => c.categoryId), ...(input.buckets ?? []).map((b) => b.categoryId)])];
    const owned = ids.length
      ? await ctx.db
          .select({ id: categories.id, kind: categoryGroups.kind })
          .from(categories)
          .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
          .where(and(eq(categories.householdId, householdId), inArray(categories.id, ids)))
      : [];
    const kindOf = new Map(owned.map((row) => [row.id, row.kind]));
    for (const id of ids) {
      const kind = kindOf.get(id);
      if (!kind) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
      if (kind !== "income" && kind !== "expense") throw new TRPCError({ code: "BAD_REQUEST", message: "Only income and expense categories can have a budget" });
    }
    for (const bucket of input.buckets ?? []) {
      if (kindOf.get(bucket.categoryId) !== "expense") throw new TRPCError({ code: "BAD_REQUEST", message: "Only expense categories have a flex bucket" });
    }

    const [existing, flexRows, current] = await Promise.all([
      ctx.db.select().from(budgets).where(eq(budgets.householdId, householdId)),
      ctx.db.select().from(flexBudgets).where(eq(flexBudgets.householdId, householdId)),
      loadBudgetSettings(ctx.db, householdId),
    ]);
    const entriesOf = (categoryId: string): BudgetEntry[] =>
      existing.filter((row) => row.categoryId === categoryId).map((row) => ({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover }));

    await inTransaction(ctx.db, async (tx) => {
      await tx
        .insert(budgetSettings)
        .values({ userId, householdId, system: input.system, defaultScope: current.defaultScope })
        .onConflictDoUpdate({ target: budgetSettings.householdId, set: { system: input.system, updatedAt: new Date() } });
      for (const bucket of input.buckets ?? []) await setBucket(tx, ctx.scope, bucket.categoryId, bucket.bucket);
      for (const category of input.categories) {
        const entries = entriesOf(category.categoryId);
        if (category.amountCents === 0 && entryInEffect(entries, input.month) === null) continue;
        const rollover = kindOf.get(category.categoryId) === "expense" ? (entryInEffect(entries, input.month)?.rollover ?? false) : false;
        await writeCategoryBudgets(tx, ctx.scope, category.categoryId, [{ month: input.month, amountCents: category.amountCents, rollover }]);
      }
      if (input.system === "flex" && input.flexibleCents !== undefined) {
        const entries: BudgetEntry[] = flexRows.map((row) => ({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover }));
        await writeFlexBudgets(tx, ctx.scope, [{ month: input.month, amountCents: input.flexibleCents, rollover: entryInEffect(entries, input.month)?.rollover ?? false }]);
      }
    });
    return { system: input.system };
  }),
});
