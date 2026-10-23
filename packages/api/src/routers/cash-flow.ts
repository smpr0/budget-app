import { addPeriods, periodBounds, periodKeyOf, periodLabel, periodSeries, isPartialPeriod, sumFlow, toUtcDateString } from "@budget/core";
import { categories, categoryGroups, eq } from "@budget/db";
import { cashFlowBreakdownInput, cashFlowPeriodsInput } from "@budget/validators";

import { earliestTransactionDate, flowByMonth, flowDetail } from "../cash-flow";
import { countHiddenAccounts } from "../queries";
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
});
