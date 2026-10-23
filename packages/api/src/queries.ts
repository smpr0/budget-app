import {
  addDays,
  balanceOn,
  balanceTrend,
  categoryFromRules,
  CHANGE_DAYS,
  duplicateKey,
  flagDuplicates,
  isLiability,
  summarizeNetWorth,
  TREND_DAYS,
  type AccountType,
  type CategorizationRule,
  type DatedChange,
  type DailyNetWorthAccount,
  type NetWorthAccount,
} from "@budget/core";
import {
  accounts,
  and,
  gt,
  plaidItems,
  categories,
  categoryGroups,
  desc,
  eq,
  getTableColumns,
  asc,
  inArray,
  ne,
  gte,
  ilike,
  isNull,
  lt,
  lte,
  or,
  sql,
  rules,
  transactionSplits,
  transactions,
  user,
  type Database,
  type Scope,
} from "@budget/db";
import { UNCATEGORIZED, type TransactionListInput } from "@budget/validators";

/**
 * Accounts the caller may see: every account of the household except other members' private ones. Use it in WHERE
 * clauses on `accounts`.
 */
export const visibleAccount = (scope: Scope) =>
  and(eq(accounts.householdId, scope.householdId), or(eq(accounts.isPrivate, false), eq(accounts.userId, scope.userId)));

/**
 * SQL: the transaction is in an account the caller may see (see `visibleAccount`). Like `hasSplits`, use it in WHERE
 * clauses only. Every query over transactions must include it, so a private account never leaks into totals.
 */
export const inVisibleAccount = (scope: Scope) =>
  sql`${transactions.accountId} in (select ${accounts.id} from ${accounts} where ${accounts.householdId} = ${scope.householdId} and (${accounts.isPrivate} = false or ${accounts.userId} = ${scope.userId}))`;

/** How many accounts of the household are private to someone else, for the "1 private account hidden" note. */
export async function countHiddenAccounts(db: Database, scope: Scope): Promise<number> {
  const [row] = await db
    .select({ count: sql<string>`count(*)` })
    .from(accounts)
    .where(and(eq(accounts.householdId, scope.householdId), eq(accounts.isPrivate, true), ne(accounts.userId, scope.userId)));
  return Number(row?.count ?? 0);
}

/** Accounts with current balances (opening balance + sum of transactions). */
export async function listAccountsWithBalances(db: Database, scope: Scope) {
  const rows = await db
    .select({
      ...getTableColumns(accounts),
      transactionTotal: sql<string>`coalesce(sum(${transactions.amountCents}), 0)`,
      transactionCount: sql<string>`count(${transactions.id})`,
      lastTransactionDate: sql<string | null>`max(${transactions.date})`,
      lastSyncedAt: plaidItems.lastSyncedAt,
    })
    .from(accounts)
    .leftJoin(transactions, eq(transactions.accountId, accounts.id))
    .leftJoin(plaidItems, eq(plaidItems.id, accounts.plaidItemId))
    .where(visibleAccount(scope))
    .groupBy(accounts.id, plaidItems.id)
    .orderBy(accounts.createdAt);

  const ownerIds = [...new Set(rows.map((row) => row.userId))];
  const owners = ownerIds.length ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, ownerIds)) : [];
  const ownerName = new Map(owners.map((owner) => [owner.id, owner.name]));

  const items = rows.map(({ transactionTotal, transactionCount, ...account }) => ({
    ...account,
    balanceCents: account.openingBalanceCents + Number(transactionTotal),
    transactionCount: Number(transactionCount),
    ownerName: ownerName.get(account.userId) ?? null,
    isMine: account.userId === scope.userId,
  }));

  return { items, summary: summarizeNetWorth(items), hiddenAccountCount: await countHiddenAccounts(db, scope) };
}

/**
 * SQL: the transaction has been split across categories. Use it in WHERE clauses only: drizzle drops the table prefix
 * from columns in a single-table select list, which would make this compare the wrong columns.
 */
export const hasSplits = sql`exists (select 1 from ${transactionSplits} where ${transactionSplits.transactionId} = ${transactions.id})`;
const hasSplitIn = (categoryCondition: ReturnType<typeof sql>) =>
  sql`exists (select 1 from ${transactionSplits} where ${transactionSplits.transactionId} = ${transactions.id} and ${categoryCondition})`;

/** A true/false/undefined filter flag: true keeps rows where `condition` holds, false keeps the rest, undefined does nothing. */
const flagCondition = (flag: boolean | undefined, condition: ReturnType<typeof sql>) =>
  flag === undefined ? undefined : flag ? condition : sql`not (${condition})`;

/** Any of the given categories (or none, for `UNCATEGORIZED`); a split transaction matches if any of its parts does. */
function inCategories(ids: readonly string[]) {
  const real = ids.filter((categoryId) => categoryId !== UNCATEGORIZED);
  return or(
    ids.includes(UNCATEGORIZED)
      ? or(and(isNull(transactions.categoryId), sql`not ${hasSplits}`), hasSplitIn(sql`${transactionSplits.categoryId} is null`))
      : undefined,
    real.length ? or(inArray(transactions.categoryId, real), hasSplitIn(inArray(transactionSplits.categoryId, real))) : undefined,
  );
}

/** The list input; `sort` may be left out by callers inside the API (the router always has it, defaulted). */
type ListOptions = Omit<TransactionListInput, "sort"> & { sort?: TransactionListInput["sort"] };

function filterConditions(scope: Scope, opts: ListOptions) {
  const amount = sql`abs(${transactions.amountCents})`;
  const pattern = opts.search ? `%${opts.search.replace(/[\\%_]/g, "\\$&")}%` : null;
  return [
    eq(transactions.householdId, scope.householdId),
    inVisibleAccount(scope),
    opts.accountId ? eq(transactions.accountId, opts.accountId) : undefined,
    opts.accountIds?.length ? inArray(transactions.accountId, opts.accountIds) : undefined,
    opts.categoryIds?.length ? inCategories(opts.categoryIds) : undefined,
    opts.merchants?.length ? inArray(transactions.merchant, opts.merchants) : undefined,
    flagCondition(opts.hasNotes, sql`coalesce(${transactions.notes}, '') <> ''`),
    flagCondition(opts.isSplit, hasSplits),
    flagCondition(opts.isTransfer, sql`${transactions.transferId} is not null`),
    flagCondition(opts.fromBank, sql`${transactions.plaidTransactionId} is not null`),
    flagCondition(opts.reviewed, sql`${transactions.reviewedAt} is not null`),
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

/** The order for each sort. Ties fall back to a fixed order so offset paging never repeats or skips a row. */
function listOrder(sort: ListOptions["sort"]) {
  const amount = sql`abs(${transactions.amountCents})`;
  const newest = [desc(transactions.date), desc(transactions.createdAt), desc(transactions.id)];
  switch (sort) {
    case "date_asc":
      return [asc(transactions.date), asc(transactions.createdAt), asc(transactions.id)];
    case "amount_desc":
      return [desc(amount), ...newest];
    case "amount_asc":
      return [asc(amount), ...newest];
    case "merchant_asc":
      return [asc(sql`lower(${transactions.merchant})`), ...newest];
    default:
      return newest;
  }
}

/**
 * The day's net (money in minus money out, transfers left out) over everything the filters match, for the given
 * dates: the heading totals of a date-grouped list, exact even when a day continues on the next page.
 */
async function dayTotals(db: Database, scope: Scope, opts: ListOptions, dates: readonly string[]) {
  if (dates.length === 0) return {};
  const rows = await db
    .select({ date: transactions.date, totalCents: sql<string>`coalesce(sum(${transactions.amountCents}), 0)` })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .where(
      and(
        ...filterConditions(scope, opts),
        inArray(transactions.date, [...dates]),
        isNull(transactions.transferId),
        sql`${categoryGroups.kind} is distinct from 'transfer'`,
      ),
    )
    .groupBy(transactions.date);
  return Object.fromEntries(rows.map((row) => [row.date, Number(row.totalCents)]));
}

/** Newest first unless `sort` says otherwise, paged by offset. `dayTotals` is set for the date sorts. */
export async function listTransactions(db: Database, scope: Scope, opts: ListOptions) {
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
      updatedAt: transactions.updatedAt,
      createdAt: transactions.createdAt,
      reviewedAt: transactions.reviewedAt,
      createdById: transactions.userId,
      editedByName: user.name,
      splitCount: sql<number>`(select count(*)::int from ${transactionSplits} where ${transactionSplits.transactionId} = ${transactions.id})`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .leftJoin(user, eq(user.id, transactions.updatedBy))
    .where(and(...filterConditions(scope, opts)))
    .orderBy(...listOrder(opts.sort))
    .limit(opts.limit + 1)
    .offset(opts.cursor);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const creatorIds = [...new Set(page.map((row) => row.createdById))];
  const creators = creatorIds.length ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, creatorIds)) : [];
  const creatorName = new Map(creators.map((creator) => [creator.id, creator.name]));
  const items = page.map(({ createdById, ...row }) => ({ ...row, createdByName: creatorName.get(createdById) ?? null }));
  const byDate = opts.sort === "date_desc" || opts.sort === "date_asc";
  return {
    items,
    nextCursor: hasMore ? opts.cursor + opts.limit : null,
    dayTotals: byDate ? await dayTotals(db, scope, opts, [...new Set(items.map((row) => row.date))]) : {},
  };
}

/**
 * How often each category is used on the visible, non-transfer transactions: for one merchant (case-insensitive) and
 * overall. Split parts are not counted. Feeds the "Recommended" group of the category picker.
 */
export async function categoryUsage(db: Database, scope: Scope, merchant: string) {
  const count = sql<string>`count(*)`;
  const where = [
    eq(transactions.householdId, scope.householdId),
    inVisibleAccount(scope),
    isNull(transactions.transferId),
    sql`${transactions.categoryId} is not null`,
  ];
  const usage = (extra?: ReturnType<typeof sql>) =>
    db
      .select({ categoryId: transactions.categoryId, count })
      .from(transactions)
      .where(and(...where, extra))
      .groupBy(transactions.categoryId)
      .orderBy(desc(count))
      .limit(10);
  const [forMerchant, overall] = await Promise.all([
    merchant ? usage(sql`lower(${transactions.merchant}) = ${merchant.toLowerCase()}`) : Promise.resolve([]),
    usage(),
  ]);
  const clean = (rows: { categoryId: string | null; count: string }[]) =>
    rows.map((row) => ({ categoryId: row.categoryId!, count: Number(row.count) }));
  return { forMerchant: clean(forMerchant), overall: clean(overall) };
}

/**
 * Distinct merchant names of the visible transactions with how many each has, most used first (then A to Z), for the
 * Merchants filter. A blank `search` lists them all; at most `limit` come back.
 */
export async function listMerchants(db: Database, scope: Scope, opts: { search?: string; limit: number }) {
  const pattern = opts.search?.trim() ? `%${opts.search.trim().replace(/[\\%_]/g, "\\$&")}%` : null;
  const count = sql<string>`count(*)`;
  const rows = await db
    .select({ merchant: transactions.merchant, count })
    .from(transactions)
    .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), pattern ? ilike(transactions.merchant, pattern) : undefined))
    .groupBy(transactions.merchant)
    .orderBy(desc(count), asc(transactions.merchant))
    .limit(opts.limit);
  return rows.map((row) => ({ merchant: row.merchant, count: Number(row.count) }));
}

/**
 * For each incoming row, whether the account already has a matching transaction
 * (same date, amount and merchant). Matching is one-to-one.
 */
export async function flagExistingDuplicates(
  db: Database,
  scope: Scope,
  accountId: string,
  rows: readonly { date: string; amountCents: number; merchant: string }[],
): Promise<boolean[]> {
  const dates = rows.map((row) => row.date).sort();
  const existing = await db
    .select({ date: transactions.date, amountCents: transactions.amountCents, merchant: transactions.merchant })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, scope.householdId),
        inVisibleAccount(scope),
        eq(transactions.accountId, accountId),
        gte(transactions.date, dates[0]!),
        lte(transactions.date, dates[dates.length - 1]!),
      ),
    );
  return flagDuplicates(rows.map(duplicateKey), existing.map(duplicateKey));
}

/** The user's rules in priority order, shaped for `categoryFromRules`. */
export async function loadRules(db: Database, householdId: string): Promise<CategorizationRule[]> {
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
    .where(eq(rules.householdId, householdId))
    .orderBy(asc(rules.sortOrder), asc(rules.createdAt), asc(rules.id));
}

export { categoryFromRules };

/**
 * Money in and out per category and month between two dates (inclusive), counting each part of a split
 * transaction under its own category and leaving out transfers. `categoryId` is null for uncategorized amounts and
 * `month` is "YYYY-MM". Amounts are signed: spending is negative.
 */
export async function categoryMonthlyTotals(db: Database, scope: Scope, range: { from: string; to: string }) {
  const notTransfer = sql`${categoryGroups.kind} is distinct from 'transfer'`;
  const inRange = and(
    eq(transactions.householdId, scope.householdId),
    inVisibleAccount(scope),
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
export async function categoryTotals(db: Database, scope: Scope, range: { from: string; to: string }) {
  const totals = new Map<string | null, number>();
  for (const row of await categoryMonthlyTotals(db, scope, range)) {
    totals.set(row.categoryId, (totals.get(row.categoryId) ?? 0) + row.totalCents);
  }
  return [...totals].map(([categoryId, totalCents]) => ({ categoryId, totalCents }));
}

/**
 * Money in and money out per month between two dates (inclusive), leaving out transfers. Like the dashboard, income
 * is the sum of positive amounts and spending the sum of negative ones (as a positive number), so a refund counts as
 * income here rather than reducing spending. Months with no transactions are absent.
 */
export async function monthlyCashFlow(db: Database, scope: Scope, range: { from: string; to: string }) {
  const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;
  const rows = await db
    .select({
      month,
      incomeCents: sql<string>`coalesce(sum(case when ${transactions.amountCents} > 0 then ${transactions.amountCents} else 0 end), 0)`,
      spentCents: sql<string>`coalesce(sum(case when ${transactions.amountCents} < 0 then -${transactions.amountCents} else 0 end), 0)`,
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .where(
      and(
        eq(transactions.householdId, scope.householdId),
        inVisibleAccount(scope),
        gte(transactions.date, range.from),
        lte(transactions.date, range.to),
        isNull(transactions.transferId),
        sql`${categoryGroups.kind} is distinct from 'transfer'`,
      ),
    )
    .groupBy(month);
  return rows.map((row) => ({ month: row.month, incomeCents: Number(row.incomeCents), spentCents: Number(row.spentCents) }));
}

/**
 * Each account's balance before `range.from` (opening balance plus earlier transactions) and the change in each
 * month of the range, keyed by account. Transfers are included, since they move money between accounts. Net worth
 * and goal projections both read this.
 */
export async function accountBalanceHistory(
  db: Database,
  scope: Scope,
  range: { from: string; to: string },
  opts: { bucket?: "month" | "day"; accountIds?: readonly string[] } = {},
): Promise<(NetWorthAccount & { id: string; type: AccountType })[]> {
  // `changeByMonth` is keyed by month ("YYYY-MM") or, for a daily bucket, by date ("YYYY-MM-DD").
  const month =
    opts.bucket === "day" ? sql<string>`to_char(${transactions.date}, 'YYYY-MM-DD')` : sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;
  // An optional list of account ids narrows the result. It only ever intersects with the accounts the caller may see
  // (`visibleAccount`, `inVisibleAccount`), so an id from another household or another member's private account does nothing.
  const ids = opts.accountIds && opts.accountIds.length > 0 ? [...opts.accountIds] : null;
  const accountFilter = ids ? inArray(accounts.id, ids) : undefined;
  const transactionFilter = ids ? inArray(transactions.accountId, ids) : undefined;
  const [accountRows, before, changes] = await Promise.all([
    db
      .select({ id: accounts.id, type: accounts.type, openingBalanceCents: accounts.openingBalanceCents })
      .from(accounts)
      .where(and(visibleAccount(scope), accountFilter))
      .orderBy(accounts.createdAt),
    db
      .select({ accountId: transactions.accountId, totalCents: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), transactionFilter, lt(transactions.date, range.from)))
      .groupBy(transactions.accountId),
    db
      .select({ accountId: transactions.accountId, month, totalCents: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), transactionFilter, gte(transactions.date, range.from), lte(transactions.date, range.to)))
      .groupBy(transactions.accountId, month),
  ]);

  const beforeByAccount = new Map(before.map((row) => [row.accountId, Number(row.totalCents)]));
  return accountRows.map((account) => ({
    id: account.id,
    type: account.type,
    isLiability: isLiability(account.type),
    balanceBeforeCents: account.openingBalanceCents + (beforeByAccount.get(account.id) ?? 0),
    changeByMonth: Object.fromEntries(
      changes.filter((row) => row.accountId === account.id).map((row) => [row.month, Number(row.totalCents)]),
    ),
  }));
}

/**
 * The earliest date anything happened in the accounts the caller can see (optionally only `accountIds`): the first
 * transaction or the day an account was added. Null when there are no accounts. Start of "All time" on the net worth chart.
 */
export async function firstActivityDate(db: Database, scope: Scope, accountIds?: readonly string[]): Promise<string | null> {
  const ids = accountIds && accountIds.length > 0 ? [...accountIds] : null;
  const [account] = await db
    .select({ first: sql<string | null>`to_char(min(${accounts.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')` })
    .from(accounts)
    .where(and(visibleAccount(scope), ids ? inArray(accounts.id, ids) : undefined));
  const [transaction] = await db
    .select({ first: sql<string | null>`min(${transactions.date})` })
    .from(transactions)
    .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), ids ? inArray(transactions.accountId, ids) : undefined));
  const dates = [account?.first, transaction?.first].filter((date): date is string => !!date);
  return dates.length > 0 ? dates.sort()[0]! : null;
}

/**
 * For each visible account, its balance every week for the last 12 weeks and a month ago, for the Accounts page
 * sparklines and the group "1 month change". Built from the current balance and the transactions since the start of
 * the period (see `balanceTrend` in core).
 */
export async function accountTrends(db: Database, scope: Scope, today: string) {
  const since = addDays(today, -TREND_DAYS);
  const [{ items }, rows] = await Promise.all([
    listAccountsWithBalances(db, scope),
    db
      .select({ accountId: transactions.accountId, date: transactions.date, totalCents: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), gt(transactions.date, since)))
      .groupBy(transactions.accountId, transactions.date),
  ]);

  const changesByAccount = new Map<string, DatedChange[]>();
  for (const row of rows) {
    const list = changesByAccount.get(row.accountId) ?? [];
    list.push({ date: row.date, cents: Number(row.totalCents) });
    changesByAccount.set(row.accountId, list);
  }
  const monthAgo = addDays(today, -CHANGE_DAYS);
  return {
    today,
    accounts: items.map((account) => {
      const changes = changesByAccount.get(account.id) ?? [];
      return {
        id: account.id,
        balanceMonthAgoCents: balanceOn(account.balanceCents, changes, monthAgo),
        points: balanceTrend(account.balanceCents, changes, today),
      };
    }),
  };
}

/** What `netWorthSeries` needs for each account: the same history without the account ids. */
export async function netWorthInputs(db: Database, scope: Scope, range: { from: string; to: string }): Promise<NetWorthAccount[]> {
  return (await accountBalanceHistory(db, scope, range)).map(({ isLiability, balanceBeforeCents, changeByMonth }) => ({
    isLiability,
    balanceBeforeCents,
    changeByMonth,
  }));
}

/**
 * Money in and money out per calendar day between two dates (inclusive), leaving out transfers, defined like
 * `monthlyCashFlow`. Days with no transactions are absent; `date` is "YYYY-MM-DD".
 */
export async function dailyCashFlow(db: Database, scope: Scope, range: { from: string; to: string }) {
  const rows = await db
    .select({
      date: transactions.date,
      incomeCents: sql<string>`coalesce(sum(case when ${transactions.amountCents} > 0 then ${transactions.amountCents} else 0 end), 0)`,
      spentCents: sql<string>`coalesce(sum(case when ${transactions.amountCents} < 0 then -${transactions.amountCents} else 0 end), 0)`,
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
    .where(
      and(
        eq(transactions.householdId, scope.householdId),
        inVisibleAccount(scope),
        gte(transactions.date, range.from),
        lte(transactions.date, range.to),
        isNull(transactions.transferId),
        sql`${categoryGroups.kind} is distinct from 'transfer'`,
      ),
    )
    .groupBy(transactions.date);
  return rows.map((row) => ({ date: row.date, incomeCents: Number(row.incomeCents), spentCents: Number(row.spentCents) }));
}

/**
 * Like `accountBalanceHistory`, but the change is per day: each account's balance before `range.from` and what its
 * transactions added on each date of the range. Transfers are included. The daily net worth chart reads this.
 */
export async function accountDailyHistory(db: Database, scope: Scope, range: { from: string; to: string }): Promise<DailyNetWorthAccount[]> {
  const [accountRows, before, changes] = await Promise.all([
    db
      .select({ id: accounts.id, type: accounts.type, openingBalanceCents: accounts.openingBalanceCents })
      .from(accounts)
      .where(visibleAccount(scope))
      .orderBy(accounts.createdAt),
    db
      .select({ accountId: transactions.accountId, totalCents: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), lt(transactions.date, range.from)))
      .groupBy(transactions.accountId),
    db
      .select({ accountId: transactions.accountId, date: transactions.date, totalCents: sql<string>`sum(${transactions.amountCents})` })
      .from(transactions)
      .where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope), gte(transactions.date, range.from), lte(transactions.date, range.to)))
      .groupBy(transactions.accountId, transactions.date),
  ]);

  const beforeByAccount = new Map(before.map((row) => [row.accountId, Number(row.totalCents)]));
  return accountRows.map((account) => ({
    isLiability: isLiability(account.type),
    balanceBeforeCents: account.openingBalanceCents + (beforeByAccount.get(account.id) ?? 0),
    changeByDate: Object.fromEntries(changes.filter((row) => row.accountId === account.id).map((row) => [row.date, Number(row.totalCents)])),
  }));
}