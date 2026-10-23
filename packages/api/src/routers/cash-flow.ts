import {
  addBuckets,
  addPeriods,
  averageMain,
  bucketBounds,
  bucketKeyOf,
  budgetProgress,
  dominantSide,
  drillSeries,
  isPartialPeriod,
  MAX_ROLLOVER_MONTHS,
  monthEndDate,
  monthOf,
  periodBounds,
  periodKeyOf,
  periodLabel,
  periodSeries,
  addMonths,
  sortRows,
  sumFlow,
  summarizeRows,
  toUtcDateString,
  type BudgetEntry,
  type DrillSide,
} from "@budget/core";
import { and, budgets, categories, categoryGroups, eq, type Database, type Scope } from "@budget/db";
import { CASH_FLOW_UNCATEGORIZED, cashFlowBreakdownInput, cashFlowPeriodsInput, drillDetailInput, drillPeriodsInput, type DrillTarget } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { drillRows, earliestTransactionDate, flowByMonth, flowDetail } from "../cash-flow";
import { categoryMonthlyTotals, countHiddenAccounts } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

export const cashFlowRouter = createTRPCRouter({
  /**
   * Money in and out for each of the last `count` months, quarters or years (the current one last, flagged partial),
   * with savings and the savings rate. `hasOlder` says whether any transaction predates the first period returned.
   */
  periods: protectedProcedure.input(cashFlowPeriodsInput).query(async ({ ctx, input }) => {
    const today = toUtcDateString(new Date());
    const last = periodKeyOf(today, input.type);
    const first = addPeriods(last, -(input.count - 1));
    const range = { from: periodBounds(first).from, to: periodBounds(last).to };

    const [rows, earliest, hiddenAccountCount] = await Promise.all([
      flowByMonth(ctx.db, ctx.scope, range, input.filters),
      earliestTransactionDate(ctx.db, ctx.scope),
      countHiddenAccounts(ctx.db, ctx.scope),
    ]);
    return {
      points: periodSeries(rows, first, last, today),
      currentKey: last,
      hasOlder: earliest !== null && earliest < range.from,
      hiddenAccountCount,
    };
  }),

  /**
   * What one period was made of: money in and out per category and merchant (the page groups them by category,
   * group or merchant), the household's categories to name them, and the period's totals.
   */
  breakdown: protectedProcedure.input(cashFlowBreakdownInput).query(async ({ ctx, input }) => {
    const today = toUtcDateString(new Date());
    const range = periodBounds(input.period);
    const [rows, categoryRows, hiddenAccountCount] = await Promise.all([
      flowDetail(ctx.db, ctx.scope, range, input.filters),
      ctx.db
        .select({ id: categories.id, name: categories.name, groupId: categoryGroups.id, groupName: categoryGroups.name })
        .from(categories)
        .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
        .where(eq(categories.householdId, ctx.scope.householdId)),
      countHiddenAccounts(ctx.db, ctx.scope),
    ]);
    return {
      period: input.period,
      label: periodLabel(input.period),
      ...range,
      partial: isPartialPeriod(input.period, today),
      rows,
      categories: categoryRows,
      ...sumFlow(rows),
      hiddenAccountCount,
    };
  }),

  /**
   * One category, group or merchant over time: its money per bucket (day, week, month, quarter or year, the current
   * one last), the average, and whether the page is about spending or income. Spending is drawn above the line and
   * credits (refunds) below it. The id of an unknown or other household's category or group is NOT_FOUND.
   */
  drillPeriods: protectedProcedure.input(drillPeriodsInput).query(async ({ ctx, input }) => {
    const today = toUtcDateString(new Date());
    const last = bucketKeyOf(today, input.type);
    const first = addBuckets(input.type, last, -(input.count - 1));
    const range = { from: bucketBounds(input.type, first).from, to: bucketBounds(input.type, last).to };

    const resolved = await resolveTarget(ctx.db, ctx.scope, input.target);
    const [rows, earliest, hiddenAccountCount] = await Promise.all([
      drillRows(ctx.db, ctx.scope, range, input.target, input.filters),
      earliestTransactionDate(ctx.db, ctx.scope),
      countHiddenAccounts(ctx.db, ctx.scope),
    ]);
    const amounts = rows.map((row) => ({ date: row.date, amountCents: row.shareCents }));
    const side = resolved.side ?? dominantSide(amounts);
    const points = drillSeries(amounts, side, input.type, first, last, today);
    return {
      target: { ...input.target, name: resolved.name, groupName: resolved.groupName },
      side,
      type: input.type,
      points,
      averageCents: averageMain(points),
      currentKey: last,
      hasOlder: earliest !== null && earliest < range.from,
      hiddenAccountCount,
    };
  }),

  /**
   * The transactions of one bucket (newest first), their summary (count, total, largest, average, first and last date)
   * and, for an expense category with a budget, its budget for the bucket's month.
   */
  drillDetail: protectedProcedure.input(drillDetailInput).query(async ({ ctx, input }) => {
    const today = toUtcDateString(new Date());
    const range = bucketBounds(input.type, input.key);
    const resolved = await resolveTarget(ctx.db, ctx.scope, input.target);
    const rows = await drillRows(ctx.db, ctx.scope, range, input.target, input.filters);
    const side = input.side ?? resolved.side ?? dominantSide(rows.map((row) => ({ date: row.date, amountCents: row.shareCents })));

    const sorted = sortRows(rows.map((row) => ({ ...row, amountCents: row.amountCents })), "date-desc");
    const summary = summarizeRows(rows.map((row) => ({ date: row.date, amountCents: row.shareCents })), side);

    let budget: { month: string; progress: ReturnType<typeof budgetProgress> } | null = null;
    if (input.target.kind === "category" && resolved.side === "expense") {
      const month = monthOf(range.to < today ? range.to : today);
      const [entryRows, totals] = await Promise.all([
        ctx.db.select().from(budgets).where(and(eq(budgets.householdId, ctx.scope.householdId), eq(budgets.categoryId, input.target.id))),
        categoryMonthlyTotals(ctx.db, ctx.scope, { from: `${addMonths(month, -MAX_ROLLOVER_MONTHS)}-01`, to: monthEndDate(month) }),
      ]);
      const entries: BudgetEntry[] = entryRows.map((row) => ({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover }));
      const spentByMonth: Record<string, number> = {};
      for (const row of totals) if (row.categoryId === input.target.id) spentByMonth[row.month] = (spentByMonth[row.month] ?? 0) - row.totalCents;
      budget = { month, progress: budgetProgress(entries, spentByMonth, month) };
    }

    return { side, rows: sorted, summary, budget, from: range.from, to: range.to };
  }),
});

/** What the target is called and which direction it is about; the category or group must belong to the household. */
async function resolveTarget(
  db: Database,
  scope: Scope,
  target: DrillTarget,
): Promise<{ name: string; groupName: string | null; side: DrillSide | null }> {
  const sideOf = (kind: string) => (kind === "income" ? "income" : kind === "expense" ? "expense" : null);
  if (target.kind === "merchant") return { name: target.id, groupName: null, side: null };
  if (target.id === CASH_FLOW_UNCATEGORIZED) return { name: "Uncategorized", groupName: null, side: null };
  if (target.kind === "category") {
    const [row] = await db
      .select({ name: categories.name, groupName: categoryGroups.name, kind: categoryGroups.kind })
      .from(categories)
      .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(eq(categories.id, target.id), eq(categories.householdId, scope.householdId)));
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
    return { name: row.name, groupName: row.groupName, side: sideOf(row.kind) };
  }
  const [group] = await db
    .select({ name: categoryGroups.name, kind: categoryGroups.kind })
    .from(categoryGroups)
    .where(and(eq(categoryGroups.id, target.id), eq(categoryGroups.householdId, scope.householdId)));
  if (!group) throw new TRPCError({ code: "NOT_FOUND", message: "Group not found" });
  return { name: group.name, groupName: null, side: sideOf(group.kind) };
}
