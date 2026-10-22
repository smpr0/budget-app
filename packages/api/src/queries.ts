import { categoryFromRules, duplicateKey, flagDuplicates, summarizeNetWorth, type CategorizationRule } from "@budget/core";
import {
  accounts,
  and,
  categories,
  categoryGroups,
  desc,
  eq,
  getTableColumns,
  asc,
  gte,
  ilike,
  isNull,
  lte,
  or,
  sql,
  rules,
  transactionSplits,
  transactions,
  type Database,
} from "@budget/db";
import { UNCATEGORIZED, type TransactionListInput } from "@budget/validators";

/** Accounts with current balances (opening balance + sum of transactions). */
export async function listAccountsWithBalances(db: Database, userId: string) {
  const rows = await db
    .select({
      ...getTableColumns(accounts),
      transactionTotal: sql<string>`coalesce(sum(${transactions.amountCents}), 0)`,
      transactionCount: sql<string>`count(${transactions.id})`,
    })
    .from(accounts)
    .leftJoin(transactions, eq(transactions.accountId, accounts.id))
    .where(eq(accounts.userId, userId))
    .groupBy(accounts.id)
    .orderBy(accounts.createdAt);

  const items = rows.map(({ transactionTotal, transactionCount, ...account }) => ({
    ...account,
    balanceCents: account.openingBalanceCents + Number(transactionTotal),
    transactionCount: Number(transactionCount),
  }));

  return { items, summary: summarizeNetWorth(items) };
}

/**
 * SQL: the transaction has been split across categories. Use it in WHERE clauses only: drizzle drops the table prefix
 * from columns in a single-table select list, which would make this compare the wrong columns.
 */
export const hasSplits = sql`exists (select 1 from ${transactionSplits} where ${transactionSplits.transactionId} = ${transactions.id})`;
const hasSplitIn = (categoryCondition: ReturnType<typeof sql>) =>
  sql`exists (select 1 from ${transactionSplits} where ${transactionSplits.transactionId} = ${transactions.id} and ${categoryCondition})`;

function filterConditions(userId: string, opts: TransactionListInput) {
  const amount = sql`abs(${transactions.amountCents})`;
  const pattern = opts.search ? `%${opts.search.replace(/[\\%_]/g, "\\$&")}%` : null;
  return [
    eq(transactions.userId, userId),
    opts.accountId ? eq(transactions.accountId, opts.accountId) : undefined,
    // A split transaction matches a category if any of its parts does.
    opts.categoryId === UNCATEGORIZED
      ? or(and(isNull(transactions.categoryId), sql`not ${hasSplits}`), hasSplitIn(sql`${transactionSplits.categoryId} is null`))
      : opts.categoryId
        ? or(eq(transactions.categoryId, opts.categoryId), hasSplitIn(sql`${transactionSplits.categoryId} = ${opts.categoryId}`))
        : undefined,
    pattern ? or(ilike(transactions.merchant, pattern), ilike(transactions.notes, pattern)) : undefined,
    opts.dateFrom ? gte(transactions.date, opts.dateFrom) : undefined,
    opts.dateTo ? lte(transactions.date, opts.dateTo) : undefined,
    opts.flow === "expense" ? sql`${transactions.amountCents} < 0` : undefined,
    opts.flow === "income" ? sql`${transactions.amountCents} > 0` : undefined,
    opts.minAmountCents !== undefined ? sql`${amount} >= ${opts.minAmountCents}` : undefined,
    opts.maxAmountCents !== undefined ? sql`${amount} <= ${opts.maxAmountCents}` : undefined,
  ];
}

/** Newest first, paged by offset. */
export async function listTransactions(db: Database, userId: string, opts: TransactionListInput) {
  const rows = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      accountName: accounts.name,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryKind: categoryGroups.kind,
      date: transactions.date,
      amountCents: transactions.amountCents,
      merchant: transactions.merchant,
      notes: transactions.notes,
      transferId: transactions.transferId,
      splitCount: sql<number>`(select count(*)::int from ${transactionSplits} where ${transactionSplits.transactionId} = ${transactions.id})`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .where(and(...filterConditions(userId, opts)))
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
    .limit(opts.limit + 1)
    .offset(opts.cursor);

  const hasMore = rows.length > opts.limit;
  return {
    items: hasMore ? rows.slice(0, opts.limit) : rows,
    nextCursor: hasMore ? opts.cursor + opts.limit : null,
  };
}

/**
 * For each incoming row, whether the account already has a matching transaction
 * (same date, amount and merchant). Matching is one-to-one.
 */
export async function flagExistingDuplicates(
  db: Database,
  userId: string,
  accountId: string,
  rows: readonly { date: string; amountCents: number; merchant: string }[],
): Promise<boolean[]> {
  const dates = rows.map((row) => row.date).sort();
  const existing = await db
    .select({ date: transactions.date, amountCents: transactions.amountCents, merchant: transactions.merchant })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        gte(transactions.date, dates[0]!),
        lte(transactions.date, dates[dates.length - 1]!),
      ),
    );
  return flagDuplicates(rows.map(duplicateKey), existing.map(duplicateKey));
}

/** The user's rules in priority order, shaped for `categoryFromRules`. */
export async function loadRules(db: Database, userId: string): Promise<CategorizationRule[]> {
  return db
    .select({
      merchantMatch: rules.merchantMatch,
      merchantValue: rules.merchantValue,
      direction: rules.direction,
      minAmountCents: rules.minAmountCents,
      maxAmountCents: rules.maxAmountCents,
      categoryId: rules.categoryId,
    })
    .from(rules)
    .where(eq(rules.userId, userId))
    .orderBy(asc(rules.sortOrder), asc(rules.createdAt), asc(rules.id));
}

export { categoryFromRules };

/**
 * Money in and out per category and month between two dates (inclusive), counting each part of a split
 * transaction under its own category and leaving out transfers. `categoryId` is null for uncategorized amounts and
 * `month` is "YYYY-MM". Amounts are signed: spending is negative.
 */
export async function categoryMonthlyTotals(db: Database, userId: string, range: { from: string; to: string }) {
  const notTransfer = sql`${categoryGroups.kind} is distinct from 'transfer'`;
  const inRange = and(
    eq(transactions.userId, userId),
    gte(transactions.date, range.from),
    lte(transactions.date, range.to),
    isNull(transactions.transferId),
  );
  const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;

  const [whole, parts] = await Promise.all([
    db
      .select({ categoryId: transactions.categoryId, month, totalCents: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(inRange, notTransfer, sql`not ${hasSplits}`))
      .groupBy(transactions.categoryId, month),
    db
      .select({ categoryId: transactionSplits.categoryId, month, totalCents: sql<string>`sum(${transactionSplits.amountCents})` })
      .from(transactionSplits)
      .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
      .leftJoin(categories, eq(categories.id, transactionSplits.categoryId))
      .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(and(inRange, notTransfer))
      .groupBy(transactionSplits.categoryId, month),
  ]);

  const totals = new Map<string, { categoryId: string | null; month: string; totalCents: number }>();
  for (const row of [...whole, ...parts]) {
    const key = `${row.categoryId ?? ""}|${row.month}`;
    const existing = totals.get(key);
    if (existing) existing.totalCents += Number(row.totalCents);
    else totals.set(key, { categoryId: row.categoryId, month: row.month, totalCents: Number(row.totalCents) });
  }
  return [...totals.values()];
}

/** Money in and out per category between two dates: `categoryMonthlyTotals` summed over the months. */
export async function categoryTotals(db: Database, userId: string, range: { from: string; to: string }) {
  const totals = new Map<string | null, number>();
  for (const row of await categoryMonthlyTotals(db, userId, range)) {
    totals.set(row.categoryId, (totals.get(row.categoryId) ?? 0) + row.totalCents);
  }
  return [...totals].map(([categoryId, totalCents]) => ({ categoryId, totalCents }));
}
