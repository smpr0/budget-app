import {
  addDays,
  addMonths,
  gettingStartedSteps,
  mergeDashboardLayout,
  monthBounds,
  monthOf,
  netWorthDailySeries,
  netWorthRangeStart,
  percentChange,
  recapWeeks,
  spendingTrendSeries,
  toUtcDateString,
} from "@budget/core";
import { and, budgets, count, dashboardLayouts, eq, gte, goals, isNull, lt, recurringItems, sql, transactions, categories, categoryGroups } from "@budget/db";
import { dashboardLayoutInput, netWorthTrendInput } from "@budget/validators";

import { accountDailyHistory, countHiddenAccounts, dailyCashFlow, inVisibleAccount, listAccountsWithBalances, listTransactions } from "../queries";
import { listRecurring } from "../recurring";
import { createTRPCRouter, protectedProcedure } from "../trpc";

// "Today" is the UTC date until there is a per-user time zone, like "this month" elsewhere.
const today = () => toUtcDateString(new Date());

export const dashboardRouter = createTRPCRouter({
  /**
   * Net worth plus this month's income and spending. Transfers are excluded.
   * "This month" is the current UTC month until users get a time zone setting.
   */
  summary: protectedProcedure.query(async ({ ctx }) => {
    const { householdId } = ctx.scope;
    const { start, end } = monthBounds(toUtcDateString(new Date()));

    const [accounts, totals, recent] = await Promise.all([
      listAccountsWithBalances(ctx.db, ctx.scope),
      ctx.db
        .select({
          incomeCents: sql<string>`coalesce(sum(case when ${transactions.amountCents} > 0 then ${transactions.amountCents} else 0 end), 0)`,
          spentCents: sql<string>`coalesce(sum(case when ${transactions.amountCents} < 0 then -${transactions.amountCents} else 0 end), 0)`,
        })
        .from(transactions)
        .leftJoin(categories, eq(categories.id, transactions.categoryId))
        .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
        .where(
          and(
            eq(transactions.householdId, householdId),
            inVisibleAccount(ctx.scope),
            gte(transactions.date, start),
            lt(transactions.date, end),
            sql`${categoryGroups.kind} is distinct from 'transfer'`,
            isNull(transactions.transferId),
          ),
        ),
      listTransactions(ctx.db, ctx.scope, { limit: 5, cursor: 0 }),
    ]);

    const incomeCents = Number(totals[0]?.incomeCents ?? 0);
    const spentCents = Number(totals[0]?.spentCents ?? 0);

    return {
      ...accounts.summary,
      accountCount: accounts.items.length,
      hiddenAccountCount: accounts.hiddenAccountCount,
      incomeCents,
      spentCents,
      cashFlowCents: incomeCents - spentCents,
      recent: recent.items,
    };
  }),

  /**
   * The signed-in person's dashboard layout: every widget, in order, with whether it is on. Someone who never
   * customized gets the default; widgets added since they saved appear at the end.
   */
  layout: protectedProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.select({ layout: dashboardLayouts.layout }).from(dashboardLayouts).where(eq(dashboardLayouts.userId, ctx.scope.userId));
    return mergeDashboardLayout(row?.layout);
  }),

  /** Saves the signed-in person's dashboard layout (one row per person; household members have their own). */
  saveLayout: protectedProcedure.input(dashboardLayoutInput).mutation(async ({ ctx, input }) => {
    const { userId } = ctx.scope;
    await ctx.db
      .insert(dashboardLayouts)
      .values({ userId, layout: input.layout })
      .onConflictDoUpdate({ target: dashboardLayouts.userId, set: { layout: input.layout, updatedAt: new Date() } });
    return mergeDashboardLayout(input.layout);
  }),

  /**
   * Net worth at the end of each day over a range ending today, with the change from the first day. The percentage
   * is null when the net worth at the start was zero.
   */
  netWorthTrend: protectedProcedure.input(netWorthTrendInput).query(async ({ ctx, input }) => {
    const to = today();
    const from = netWorthRangeStart(input.range, to);
    const [accounts, hiddenAccountCount] = await Promise.all([accountDailyHistory(ctx.db, ctx.scope, { from, to }), countHiddenAccounts(ctx.db, ctx.scope)]);
    const points = netWorthDailySeries(accounts, from, to);
    const first = points[0]?.netWorthCents ?? 0;
    const last = points[points.length - 1]?.netWorthCents ?? 0;
    return {
      points,
      netWorthCents: last,
      changeCents: last - first,
      changePercent: percentChange(first, last),
      hasAccounts: accounts.length > 0,
      hiddenAccountCount,
    };
  }),

  /**
   * Spending so far this month against last month, day by day (running totals, transfers left out). Also what had
   * been spent by this day of last month, to compare like with like.
   */
  spendingTrend: protectedProcedure.query(async ({ ctx }) => {
    const now = today();
    const month = monthOf(now);
    const lastMonth = addMonths(month, -1);
    const [rows, hiddenAccountCount] = await Promise.all([
      dailyCashFlow(ctx.db, ctx.scope, { from: `${lastMonth}-01`, to: now }),
      countHiddenAccounts(ctx.db, ctx.scope),
    ]);
    const points = spendingTrendSeries(rows.map((row) => ({ date: row.date, spentCents: row.spentCents })), now);
    const todayPoint = points[Number(now.slice(8, 10)) - 1];
    return {
      month,
      lastMonth,
      points,
      /** Spent so far this month. */
      thisMonthCents: todayPoint?.thisMonthCents ?? 0,
      /** Spent last month by this day of the month. */
      lastMonthSameDayCents: todayPoint?.lastMonthCents ?? 0,
      hiddenAccountCount,
    };
  }),

  /**
   * Last full week (Sunday to Saturday) against the week before: how net worth and spending moved, and which
   * recurring bills and paychecks fall in the next seven days.
   */
  weeklyRecap: protectedProcedure.query(async ({ ctx }) => {
    const now = today();
    const weeks = recapWeeks(now);
    const startOfSeries = addDays(weeks.previousFrom, -1);
    const [accounts, flow, recurring, hiddenAccountCount] = await Promise.all([
      accountDailyHistory(ctx.db, ctx.scope, { from: startOfSeries, to: weeks.to }),
      dailyCashFlow(ctx.db, ctx.scope, { from: weeks.previousFrom, to: weeks.to }),
      listRecurring({ db: ctx.db, scope: ctx.scope, today: now, includeDismissed: false }),
      countHiddenAccounts(ctx.db, ctx.scope),
    ]);

    const netWorthOn = new Map(netWorthDailySeries(accounts, startOfSeries, weeks.to).map((point) => [point.date, point.netWorthCents]));
    const nw = (date: string) => netWorthOn.get(date) ?? 0;
    const sum = (from: string, to: string, field: "spentCents" | "incomeCents") =>
      flow.filter((row) => row.date >= from && row.date <= to).reduce((total, row) => total + row[field], 0);

    const horizon = addDays(now, 6);
    return {
      from: weeks.from,
      to: weeks.to,
      hasData: accounts.length > 0,
      netWorthCents: nw(weeks.to),
      netWorthChangeCents: nw(weeks.to) - nw(weeks.previousTo),
      previousNetWorthChangeCents: nw(weeks.previousTo) - nw(startOfSeries),
      spentCents: sum(weeks.from, weeks.to, "spentCents"),
      previousSpentCents: sum(weeks.previousFrom, weeks.previousTo, "spentCents"),
      incomeCents: sum(weeks.from, weeks.to, "incomeCents"),
      upcoming: recurring
        .filter((item) => item.status === "confirmed" && item.billStatus !== "paid" && item.nextDate >= now && item.nextDate <= horizon)
        .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
        .map((item) => ({ id: item.id, merchant: item.merchant, kind: item.kind, amountCents: Math.abs(item.expectedAmountCents), nextDate: item.nextDate })),
      hiddenAccountCount,
    };
  }),

  /**
   * Investment accounts and their balances. The app doesn't track holdings or prices yet, so there is no daily change
   * and no list of movers: `holdingsAvailable` says so, and the widget has to say it too instead of showing numbers.
   */
  investments: protectedProcedure.query(async ({ ctx }) => {
    const { items, hiddenAccountCount } = await listAccountsWithBalances(ctx.db, ctx.scope);
    const accounts = items
      .filter((account) => account.type === "investment")
      .map((account) => ({ id: account.id, name: account.name, balanceCents: account.balanceCents }))
      .sort((a, b) => b.balanceCents - a.balanceCents);
    return {
      accounts,
      totalCents: accounts.reduce((total, account) => total + account.balanceCents, 0),
      holdingsAvailable: false as const,
      hiddenAccountCount,
    };
  }),

  /** The first steps in the app and which ones this household has done. */
  gettingStarted: protectedProcedure.query(async ({ ctx }) => {
    const { householdId } = ctx.scope;
    const countOf = async (query: PromiseLike<{ n: number }[]>) => (await query)[0]?.n ?? 0;
    const [accountList, transactionCount, budgetCount, goalCount, trackedRecurring] = await Promise.all([
      listAccountsWithBalances(ctx.db, ctx.scope),
      countOf(ctx.db.select({ n: count() }).from(transactions).where(and(eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope)))),
      countOf(ctx.db.select({ n: count() }).from(budgets).where(eq(budgets.householdId, householdId))),
      countOf(ctx.db.select({ n: count() }).from(goals).where(eq(goals.householdId, householdId))),
      countOf(ctx.db.select({ n: count() }).from(recurringItems).where(and(eq(recurringItems.householdId, householdId), eq(recurringItems.status, "confirmed")))),
    ]);
    const steps = gettingStartedSteps({
      accounts: accountList.items.length,
      transactions: transactionCount,
      budgets: budgetCount,
      goals: goalCount,
      trackedRecurring,
    });
    return { steps, doneCount: steps.filter((step) => step.done).length };
  }),
});