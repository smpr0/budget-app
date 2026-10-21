import { summarizeNetWorth } from "@budget/core";
import {
  accounts,
  and,
  categories,
  categoryGroups,
  desc,
  eq,
  getTableColumns,
  sql,
  transactions,
  type Database,
} from "@budget/db";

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

/** Newest first, paged by offset. */
export async function listTransactions(
  db: Database,
  userId: string,
  opts: { accountId?: string; limit: number; cursor: number },
) {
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
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .where(
      and(
        eq(transactions.userId, userId),
        opts.accountId ? eq(transactions.accountId, opts.accountId) : undefined,
      ),
    )
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
    .limit(opts.limit + 1)
    .offset(opts.cursor);

  const hasMore = rows.length > opts.limit;
  return {
    items: hasMore ? rows.slice(0, opts.limit) : rows,
    nextCursor: hasMore ? opts.cursor + opts.limit : null,
  };
}
