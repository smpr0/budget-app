import type { FlowRow } from "@budget/core";
import { and, categories, categoryGroups, eq, gte, inArray, isNull, lte, or, sql, transactionSplits, transactions, type Database, type Scope } from "@budget/db";
import { CASH_FLOW_UNCATEGORIZED, type CashFlowFilter } from "@budget/validators";

import { hasSplits, inVisibleAccount } from "./queries";

/**
 * Queries behind the Cash Flow page. Like `monthlyCashFlow`, income is the sum of positive amounts and spending the sum
 * of negative ones (as a positive number), transfers are left out, and the caller's private-account rules apply. Unlike
 * it, each part of a split transaction counts under its own category, so a category filter sees the parts.
 */

type Range = { from: string; to: string };

const incomeSum = (amount: typeof transactions.amountCents | typeof transactionSplits.amountCents) =>
  sql<string>`coalesce(sum(case when ${amount} > 0 then ${amount} else 0 end), 0)`;
const spentSum = (amount: typeof transactions.amountCents | typeof transactionSplits.amountCents) =>
  sql<string>`coalesce(sum(case when ${amount} < 0 then -${amount} else 0 end), 0)`;

/** The parent transaction is in the household, visible, in range, not a transfer, and in the chosen accounts. */
function parentConditions(scope: Scope, range: Range, filters: CashFlowFilter | undefined) {
  return [
    eq(transactions.householdId, scope.householdId),
    inVisibleAccount(scope),
    gte(transactions.date, range.from),
    lte(transactions.date, range.to),
    isNull(transactions.transferId),
    filters?.accountIds?.length ? inArray(transactions.accountId, filters.accountIds) : undefined,
  ];
}

/** The category (or none) is one of the chosen ones; no choice means every category. */
function categoryCondition(column: typeof transactions.categoryId | typeof transactionSplits.categoryId, filters: CashFlowFilter | undefined) {
  const chosen = filters?.categoryIds ?? [];
  if (chosen.length === 0) return undefined;
  const ids = chosen.filter((id) => id !== CASH_FLOW_UNCATEGORIZED);
  return or(ids.length ? inArray(column, ids) : undefined, chosen.includes(CASH_FLOW_UNCATEGORIZED) ? isNull(column) : undefined);
}

const notTransferKind = sql`${categoryGroups.kind} is distinct from 'transfer'`;
const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;

/** Money in and out per month, for the bar chart. Months with no transactions are absent. */
export async function flowByMonth(db: Database, scope: Scope, range: Range, filters?: CashFlowFilter) {
  const [whole, parts] = await Promise.all([
    db
      .select({ month, incomeCents: incomeSum(transactions.amountCents), spentCents: spentSum(transactions.amountCents) })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(...parentConditions(scope, range, filters), notTransferKind, sql`not ${hasSplits}`, categoryCondition(transactions.categoryId, filters)))
      .groupBy(month),
    db
      .select({ month, incomeCents: incomeSum(transactionSplits.amountCents), spentCents: spentSum(transactionSplits.amountCents) })
      .from(transactionSplits)
      .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
      .leftJoin(categories, eq(categories.id, transactionSplits.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(...parentConditions(scope, range, filters), notTransferKind, categoryCondition(transactionSplits.categoryId, filters)))
      .groupBy(month),
  ]);

  const totals = new Map<string, { month: string; incomeCents: number; spentCents: number }>();
  for (const row of [...whole, ...parts]) {
    const existing = totals.get(row.month) ?? { month: row.month, incomeCents: 0, spentCents: 0 };
    existing.incomeCents += Number(row.incomeCents);
    existing.spentCents += Number(row.spentCents);
    totals.set(row.month, existing);
  }
  return [...totals.values()];
}

/** Money in and out per category and merchant between two dates, for the lists and the Sankey. */
export async function flowDetail(db: Database, scope: Scope, range: Range, filters?: CashFlowFilter): Promise<FlowRow[]> {
  const [whole, parts] = await Promise.all([
    db
      .select({
        categoryId: transactions.categoryId,
        merchant: transactions.merchant,
        incomeCents: incomeSum(transactions.amountCents),
        spentCents: spentSum(transactions.amountCents),
      })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(...parentConditions(scope, range, filters), notTransferKind, sql`not ${hasSplits}`, categoryCondition(transactions.categoryId, filters)))
      .groupBy(transactions.categoryId, transactions.merchant),
    db
      .select({
        categoryId: transactionSplits.categoryId,
        merchant: transactions.merchant,
        incomeCents: incomeSum(transactionSplits.amountCents),
        spentCents: spentSum(transactionSplits.amountCents),
      })
      .from(transactionSplits)
      .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
      .leftJoin(categories, eq(categories.id, transactionSplits.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(...parentConditions(scope, range, filters), notTransferKind, categoryCondition(transactionSplits.categoryId, filters)))
      .groupBy(transactionSplits.categoryId, transactions.merchant),
  ]);

  return [...whole, ...parts]
    .map((row) => ({ categoryId: row.categoryId, merchant: row.merchant, incomeCents: Number(row.incomeCents), spentCents: Number(row.spentCents) }))
    .filter((row) => row.incomeCents > 0 || row.spentCents > 0);
}

/** The date of the oldest transaction the caller can see (transfers included), or null if there are none. */
export async function earliestTransactionDate(db: Database, scope: Scope): Promise<string | null> {
  const [row] = await db
    .select({ date: sql<string | null>`min(${transactions.date})` })
    .from(transactions)
    .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope)));
  return row?.date ?? null;
}
