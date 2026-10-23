import type { FlowRow } from "@budget/core";
import { accounts, and, categories, categoryGroups, eq, gte, inArray, isNull, lte, or, sql, transactionSplits, transactions, user, type Database, type Scope } from "@budget/db";
import { CASH_FLOW_UNCATEGORIZED, type CashFlowFilter, type DrillTarget } from "@budget/validators";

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
    filters?.merchants?.length ? inArray(sql`lower(trim(${transactions.merchant}))`, filters.merchants.map((m) => m.trim().toLowerCase())) : undefined,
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

// ---- Drill-down ------------------------------------------------------------------------------------------------------

const NONE = CASH_FLOW_UNCATEGORIZED;

/**
 * The transactions behind one category, group or merchant between two dates, newest first. A split transaction shows
 * up once per matching part: `shareCents` is the part's amount (or the whole amount for an unsplit one), while
 * `amountCents`, `categoryId` and `splitCount` describe the transaction itself, like the Transactions list, so a row
 * can open the usual edit dialog. A merchant counts whole transactions whatever their category. Same rules as the rest
 * of the page: transfers out, private accounts of others hidden, filters applied.
 */
export async function drillRows(db: Database, scope: Scope, range: { from: string; to: string }, target: DrillTarget | null, filters?: CashFlowFilter) {
  const merchantKey = target?.id.trim().toLowerCase() ?? "";
  const wholeTarget =
    target === null
      ? sql`not ${hasSplits}`
      : target.kind === "merchant"
      ? sql`lower(trim(${transactions.merchant})) = ${merchantKey}`
      : target.id === NONE
        ? and(isNull(transactions.categoryId), sql`not ${hasSplits}`)
        : and(target.kind === "category" ? eq(transactions.categoryId, target.id) : eq(categories.groupId, target.id), sql`not ${hasSplits}`);

  const common = {
    id: transactions.id,
    accountId: transactions.accountId,
    accountName: accounts.name,
    date: transactions.date,
    amountCents: transactions.amountCents,
    merchant: transactions.merchant,
    notes: transactions.notes,
    transferId: transactions.transferId,
    updatedAt: transactions.updatedAt,
    editedByName: user.name,
    splitCount: sql<number>`(select count(*)::int from ${transactionSplits} where ${transactionSplits.transactionId} = ${transactions.id})`,
  };

  const whole = await db
    .select({ ...common, categoryId: transactions.categoryId, categoryName: categories.name, categoryKind: categoryGroups.kind })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .leftJoin(user, eq(user.id, transactions.updatedBy))
    .where(and(...parentConditions(scope, range, filters), notTransferKind, wholeTarget, categoryCondition(transactions.categoryId, filters)));

  const parts =
    target?.kind === "merchant"
      ? []
      : await db
          .select({ ...common, shareCents: transactionSplits.amountCents, shareCategoryId: transactionSplits.categoryId, shareCategoryName: categories.name, categoryKind: categoryGroups.kind })
          .from(transactionSplits)
          .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
          .innerJoin(accounts, eq(accounts.id, transactions.accountId))
          .leftJoin(categories, eq(categories.id, transactionSplits.categoryId))
          .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
          .leftJoin(user, eq(user.id, transactions.updatedBy))
          .where(
            and(
              ...parentConditions(scope, range, filters),
              notTransferKind,
              target === null
                ? undefined
                : target.id === NONE
                ? isNull(transactionSplits.categoryId)
                : target.kind === "category"
                  ? eq(transactionSplits.categoryId, target.id)
                  : eq(categories.groupId, target.id),
              categoryCondition(transactionSplits.categoryId, filters),
            ),
          );

  const rows = [
    ...whole.map((row) => ({ ...row, shareCents: row.amountCents, shareCategoryName: row.categoryName })),
    // The parent of a split has no category of its own.
    ...parts.map(({ shareCategoryId: _part, ...row }) => ({ ...row, categoryId: null as string | null, categoryName: null as string | null })),
  ];
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export type DrillRowResult = Awaited<ReturnType<typeof drillRows>>[number];

// ---- Reports page ----------------------------------------------------------------------------------------------------

/**
 * Money in and out per day and category between two dates (split parts under their own category, transfers out), for
 * the trend bars: the page buckets the days into weeks, months and so on itself.
 */
export async function flowByDay(db: Database, scope: Scope, range: Range, filters?: CashFlowFilter) {
  const [whole, parts] = await Promise.all([
    db
      .select({ date: transactions.date, categoryId: transactions.categoryId, incomeCents: incomeSum(transactions.amountCents), spentCents: spentSum(transactions.amountCents) })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(...parentConditions(scope, range, filters), notTransferKind, sql`not ${hasSplits}`, categoryCondition(transactions.categoryId, filters)))
      .groupBy(transactions.date, transactions.categoryId),
    db
      .select({ date: transactions.date, categoryId: transactionSplits.categoryId, incomeCents: incomeSum(transactionSplits.amountCents), spentCents: spentSum(transactionSplits.amountCents) })
      .from(transactionSplits)
      .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
      .leftJoin(categories, eq(categories.id, transactionSplits.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(...parentConditions(scope, range, filters), notTransferKind, categoryCondition(transactionSplits.categoryId, filters)))
      .groupBy(transactions.date, transactionSplits.categoryId),
  ]);
  const merged = new Map<string, { date: string; categoryId: string | null; incomeCents: number; spentCents: number }>();
  for (const row of [...whole, ...parts]) {
    const key = `${row.date}|${row.categoryId ?? ""}`;
    const existing = merged.get(key) ?? { date: row.date, categoryId: row.categoryId, incomeCents: 0, spentCents: 0 };
    existing.incomeCents += Number(row.incomeCents);
    existing.spentCents += Number(row.spentCents);
    merged.set(key, existing);
  }
  return [...merged.values()].filter((row) => row.incomeCents > 0 || row.spentCents > 0);
}

/** The merchants the caller can see (transfers left out), most used first, for the Filters panel. Names as first written. */
export async function merchantList(db: Database, scope: Scope, limit = 300) {
  const key = sql<string>`lower(trim(${transactions.merchant}))`;
  const rows = await db
    .select({ key, name: sql<string>`min(${transactions.merchant})`, count: sql<string>`count(*)` })
    .from(transactions)
    .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), isNull(transactions.transferId)))
    .groupBy(key)
    .orderBy(sql`count(*) desc`, key)
    .limit(limit);
  return rows.map((row) => ({ key: row.key, name: row.name.trim(), count: Number(row.count) }));
}
