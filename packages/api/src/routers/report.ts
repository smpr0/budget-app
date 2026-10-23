import {
  accountGroupOf,
  breakdownFrom,
  breakdownSeries,
  cashFlowSeries,
  groupedSeries,
  type HistoryAccount,
  monthEndDate,
  monthOf,
  monthRange,
  netWorthPerformance,
  netWorthRange,
  netWorthSeries,
  rankSpending,
  toUtcDateString,
} from "@budget/core";
import { and, categories, categoryGroups, desc, eq, savedReports } from "@budget/db";
import { MAX_SAVED_REPORTS, netWorthBreakdownInput, netWorthPerformanceInput, reportRangeInput, savedReportConfig, savedReportIdInput, savedReportInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { accountBalanceHistory, categoryTotals, countHiddenAccounts, firstActivityDate, monthlyCashFlow, netWorthInputs } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

const bounds = (input: { from: string; to: string }) => ({ from: `${input.from}-01`, to: monthEndDate(input.to) });

/** A saved report as the page uses it: the stored config is checked again, and a row that no longer fits is skipped. */
const toSaved = (row: typeof savedReports.$inferSelect) => {
  const config = savedReportConfig.safeParse(row.config);
  return config.success ? { id: row.id, name: row.name, config: config.data, updatedAt: row.updatedAt } : null;
};

const toHistoryAccounts = (rows: Awaited<ReturnType<typeof accountBalanceHistory>>): HistoryAccount[] =>
  rows.map((row) => ({ group: accountGroupOf(row.type).key, balanceBeforeCents: row.balanceBeforeCents, changeByKey: row.changeByMonth }));

export const reportRouter = createTRPCRouter({
  /** Reports a person saved on the Reports page. Per person: never shared through a household. */
  saved: createTRPCRouter({
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await ctx.db.select().from(savedReports).where(eq(savedReports.userId, ctx.scope.userId)).orderBy(desc(savedReports.updatedAt));
      return rows.flatMap((row) => toSaved(row) ?? []);
    }),

    save: protectedProcedure.input(savedReportInput).mutation(async ({ ctx, input }) => {
      const existing = await ctx.db.select({ id: savedReports.id }).from(savedReports).where(eq(savedReports.userId, ctx.scope.userId));
      if (existing.length >= MAX_SAVED_REPORTS) throw new TRPCError({ code: "BAD_REQUEST", message: `You can keep up to ${MAX_SAVED_REPORTS} saved reports. Delete one first.` });
      const [row] = await ctx.db.insert(savedReports).values({ userId: ctx.scope.userId, name: input.name, config: input.config }).returning();
      return toSaved(row!)!;
    }),

    delete: protectedProcedure.input(savedReportIdInput).mutation(async ({ ctx, input }) => {
      const deleted = await ctx.db
        .delete(savedReports)
        .where(and(eq(savedReports.id, input.id), eq(savedReports.userId, ctx.scope.userId)))
        .returning({ id: savedReports.id });
      if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
      return { id: input.id };
    }),
  }),

  /** Net worth (with assets and liabilities) at the end of each month in the range. */
  netWorth: protectedProcedure.input(reportRangeInput).query(async ({ ctx, input }) => {
    const accounts = await netWorthInputs(ctx.db, ctx.scope, bounds(input));
    return { points: netWorthSeries(accounts, monthRange(input.from, input.to)), hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope) };
  }),

  /**
   * The Net worth chart's Performance view: net worth over the chosen range (a point per day for short ranges, per
   * month for long ones), where it started, where it is and the change. `accountIds` narrows it to chosen accounts the
   * caller can see.
   */
  netWorthPerformance: protectedProcedure.input(netWorthPerformanceInput).query(async ({ ctx, input }) => {
    const today = toUtcDateString(new Date());
    const first = input.range === "all" ? await firstActivityDate(ctx.db, ctx.scope, input.accountIds) : null;
    const range = netWorthRange(input.range, today, first);
    const history = await accountBalanceHistory(ctx.db, ctx.scope, range, { bucket: range.granularity, accountIds: input.accountIds });
    return {
      ...range,
      ...netWorthPerformance(toHistoryAccounts(history), range),
      hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope),
    };
  }),

  /**
   * The Net worth chart's Breakdown view: each group's balance at the end of each month, quarter or year, with the
   * current, unfinished period marked partial.
   */
  netWorthBreakdown: protectedProcedure.input(netWorthBreakdownInput).query(async ({ ctx, input }) => {
    const today = toUtcDateString(new Date());
    const from = breakdownFrom(input.period, today);
    const history = await accountBalanceHistory(ctx.db, ctx.scope, { from, to: today }, { accountIds: input.accountIds });
    const monthly = groupedSeries(toHistoryAccounts(history), monthRange(monthOf(from), monthOf(today)));
    return { points: breakdownSeries(monthly, input.period, today), hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope) };
  }),

  /** Money in and money out per month, excluding transfers, plus totals for the range. */
  cashFlow: protectedProcedure.input(reportRangeInput).query(async ({ ctx, input }) => {
    const rows = await monthlyCashFlow(ctx.db, ctx.scope, bounds(input));
    const points = cashFlowSeries(rows, monthRange(input.from, input.to));
    const incomeCents = points.reduce((sum, p) => sum + p.incomeCents, 0);
    const spentCents = points.reduce((sum, p) => sum + p.spentCents, 0);
    return { points, incomeCents, spentCents, netCents: incomeCents - spentCents, hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope) };
  }),

  /**
   * What was spent in each category over the range, biggest first. Each part of a split counts under its own
   * category, refunds reduce the category they were filed under, and income and transfers are left out.
   */
  spendingByCategory: protectedProcedure.input(reportRangeInput).query(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    const [totals, categoryRows] = await Promise.all([
      categoryTotals(ctx.db, ctx.scope, bounds(input)),
      ctx.db
        .select({ id: categories.id, name: categories.name, groupName: categoryGroups.name, kind: categoryGroups.kind })
        .from(categories)
        .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
        .where(eq(categories.householdId, householdId)),
    ]);

    const byId = new Map(categoryRows.map((row) => [row.id, row]));
    const income = new Set<string | null>(categoryRows.filter((row) => row.kind === "income").map((row) => row.id));
    const { items, totalSpentCents } = rankSpending(totals, income);

    return {
      totalSpentCents,
      hiddenAccountCount: await countHiddenAccounts(ctx.db, ctx.scope),
      items: items.map((item) => {
        const category = item.categoryId ? byId.get(item.categoryId) : undefined;
        return {
          categoryId: item.categoryId,
          name: category?.name ?? "Uncategorized",
          groupName: category?.groupName ?? null,
          spentCents: item.spentCents,
        };
      }),
    };
  }),
});
