import { monthBounds, toUtcDateString } from "@budget/core";
import { and, categories, categoryGroups, eq, gte, isNull, lt, sql, transactions } from "@budget/db";

import { inVisibleAccount, listAccountsWithBalances, listTransactions } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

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
});
