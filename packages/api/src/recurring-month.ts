import {
  addDays,
  detectRecurring,
  itemOccurrences,
  keysMatch,
  LOOK_BACK_DAYS,
  MATCH_DAYS,
  merchantKey,
  monthDateRange,
  nextOccurrence,
  occurrenceDates,
  recurringGroup,
  summarizeMonth,
  type CardAccount,
  type MonthString,
  type OccurrenceOverride,
  type RecurringCandidate,
  type RecurringFrequency,
  type RecurringGroup,
  type OccurrenceStatus,
  type MonthSummary,
} from "@budget/core";
import {
  accounts,
  and,
  categories,
  categoryGroups,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  recurringItems,
  recurringOverrides,
  transactions,
  type Database,
  type Scope,
} from "@budget/db";
import { TRPCError } from "@trpc/server";

import { countHiddenAccounts, inVisibleAccount, visibleAccount } from "./queries";

/** Late payments are looked for this many days after the month's end. */
const LATE_DAYS = 45;
/** How far back "find a merchant" reads, like a scan. */
const SEARCH_DAYS = 548;

export type MonthRow = {
  /** `${itemId}:${date}`, unique within the month. */
  key: string;
  itemId: string;
  merchant: string;
  kind: "expense" | "income";
  frequency: RecurringFrequency;
  group: RecurringGroup;
  date: string;
  status: OccurrenceStatus;
  /** Signed, like transactions. */
  expectedAmountCents: number;
  paidAmountCents: number | null;
  paidDate: string | null;
  /** Marked paid by hand rather than matched to a transaction. */
  manual: boolean;
  variable: boolean;
  accountId: string | null;
  accountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
};

export type RecurringMonth = {
  month: MonthString;
  today: string;
  rows: MonthRow[];
  summary: MonthSummary;
  hiddenAccountCount: number;
};

type Item = typeof recurringItems.$inferSelect;

/**
 * Names and the summary block for items: the account and category names, and `recurringGroup` (which needs the
 * person's credit card accounts). Only accounts the caller can see are named.
 */
export async function itemDescriber(db: Database, scope: Scope) {
  const accountRows = await db
    .select({ id: accounts.id, name: accounts.name, type: accounts.type, mask: accounts.mask })
    .from(accounts)
    .where(visibleAccount(scope));
  const accountById = new Map(accountRows.map((a) => [a.id, a]));
  const cards: CardAccount[] = accountRows.filter((a) => a.type === "credit_card").map((a) => ({ name: a.name, mask: a.mask }));

  const categoryRows = await db
    .select({ id: categories.id, name: categories.name, kind: categoryGroups.kind })
    .from(categories)
    .innerJoin(categoryGroups, eq(categories.groupId, categoryGroups.id))
    .where(eq(categories.householdId, scope.householdId));
  const categoryById = new Map(categoryRows.map((c) => [c.id, c]));

  return (item: Pick<Item, "kind" | "merchant" | "accountId" | "categoryId">) => {
    const account = item.accountId ? accountById.get(item.accountId) : undefined;
    const category = item.categoryId ? categoryById.get(item.categoryId) : undefined;
    return {
      group: recurringGroup({ kind: item.kind, merchant: item.merchant, categoryKind: category?.kind ?? null, accountType: account?.type ?? null, cards }),
      accountName: account?.name ?? null,
      categoryName: category?.name ?? null,
    };
  };
}

/** The household's tracked items, without those tied to another member's private account. */
async function visibleTrackedItems(db: Database, scope: Scope): Promise<Item[]> {
  const all = await db
    .select()
    .from(recurringItems)
    .where(and(eq(recurringItems.householdId, scope.householdId), eq(recurringItems.status, "confirmed")));
  const hidden = new Set(
    (
      await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.householdId, scope.householdId), eq(accounts.isPrivate, true), ne(accounts.userId, scope.userId)))
    ).map((account) => account.id),
  );
  return all.filter((item) => item.accountId === null || !hidden.has(item.accountId));
}

/**
 * Every occurrence of the tracked items in a month, with its status (see `itemOccurrences`), the block it counts in
 * (see `recurringGroup`) and the month's totals. Transactions in someone else's private account are never read.
 */
export async function recurringMonth(opts: { db: Database; scope: Scope; today: string; month: MonthString }): Promise<RecurringMonth> {
  const { db, scope, today, month } = opts;
  const range = monthDateRange(month);
  const items = await visibleTrackedItems(db, scope);

  const describe = await itemDescriber(db, scope);

  const candidates: RecurringCandidate[] =
    items.length === 0
      ? []
      : await db
          .select({ date: transactions.date, amountCents: transactions.amountCents, merchant: transactions.merchant })
          .from(transactions)
          .where(
            and(
              eq(transactions.householdId, scope.householdId),
              inVisibleAccount(scope),
              isNull(transactions.transferId),
              gte(transactions.date, addDays(range.from, -(LOOK_BACK_DAYS + MATCH_DAYS))),
              lte(transactions.date, addDays(range.to, LATE_DAYS)),
            ),
          );

  const overrideRows = items.length
    ? await db
        .select()
        .from(recurringOverrides)
        .where(
          and(
            eq(recurringOverrides.householdId, scope.householdId),
            inArray(recurringOverrides.itemId, items.map((i) => i.id)),
            gte(recurringOverrides.date, addDays(range.from, -(LOOK_BACK_DAYS + MATCH_DAYS))),
            lte(recurringOverrides.date, range.to),
          ),
        )
    : [];

  const rows: MonthRow[] = [];
  for (const item of items) {
    const { group, accountName, categoryName } = describe(item);
    const overrides: OccurrenceOverride[] = overrideRows
      .filter((o) => o.itemId === item.id)
      .map((o) => ({ date: o.date, kind: o.kind, paidOn: o.paidOn, amountCents: o.amountCents }));

    for (const occurrence of itemOccurrences(item, range, today, candidates, overrides)) {
      rows.push({
        key: `${item.id}:${occurrence.date}`,
        itemId: item.id,
        merchant: item.merchant,
        kind: item.kind,
        frequency: item.frequency,
        group,
        date: occurrence.date,
        status: occurrence.status,
        expectedAmountCents: occurrence.expectedAmountCents,
        paidAmountCents: occurrence.paidAmountCents,
        paidDate: occurrence.paidDate,
        manual: occurrence.manual,
        variable: item.variable,
        accountId: item.accountId,
        accountName,
        categoryId: item.categoryId,
        categoryName,
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.merchant.localeCompare(b.merchant));
  return { month, today, rows, summary: summarizeMonth(rows), hiddenAccountCount: await countHiddenAccounts(db, scope) };
}

async function findItem(db: Database, scope: Scope, id: string): Promise<Item> {
  const item = (await visibleTrackedItems(db, scope)).find((i) => i.id === id);
  if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Recurring item not found" });
  return item;
}

/** The date after `date` the item falls on, stepping until it is later than `date`. */
function stepPast(date: string, frequency: RecurringFrequency): string {
  let next = nextOccurrence(date, frequency);
  for (let i = 0; i < 400 && next <= date; i++) next = nextOccurrence(next, frequency);
  return next;
}

/**
 * Records "paid" or "skipped" for one date of an item. The date has to be one the item falls on. When it is the date the
 * item is waiting for, the item moves on (its next date goes one interval forward, and a payment becomes its last
 * date), so the list and the dashboard agree. Marking the same date again replaces the earlier mark. Scans only ever
 * move items forward, so they never undo this.
 */
export async function markOccurrence(opts: {
  db: Database;
  scope: Scope;
  id: string;
  date: string;
  kind: "paid" | "skipped";
  paidOn?: string | null;
  /** Positive cents paid; the sign follows the item. */
  amountCents?: number | null;
}) {
  const { db, scope } = opts;
  const item = await findItem(db, scope, opts.id);
  if (!occurrenceDates({ ...item, startDate: null }, opts.date.slice(0, 7)).includes(opts.date)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That isn't a date this item falls on." });
  }
  const sign = item.expectedAmountCents < 0 ? -1 : 1;
  const paid = opts.kind === "paid";
  const values = {
    kind: opts.kind,
    paidOn: paid ? (opts.paidOn ?? opts.date) : null,
    amountCents: paid ? sign * Math.abs(opts.amountCents ?? item.expectedAmountCents) : null,
  };
  await db
    .insert(recurringOverrides)
    .values({ userId: scope.userId, householdId: scope.householdId, itemId: item.id, date: opts.date, ...values })
    .onConflictDoUpdate({ target: [recurringOverrides.itemId, recurringOverrides.date], set: values });

  if (opts.date >= item.nextDate) {
    const lastDate = paid && (item.lastDate === null || values.paidOn! > item.lastDate) ? values.paidOn! : item.lastDate;
    await db
      .update(recurringItems)
      .set({ lastDate, nextDate: stepPast(opts.date, item.frequency) })
      .where(and(eq(recurringItems.id, item.id), eq(recurringItems.householdId, scope.householdId)));
  }
  return { id: item.id, date: opts.date };
}

/**
 * Takes back a mark. If the item moved on past that date because of it, its next date goes back to the date (its last
 * date stays: only a real payment sets it).
 */
export async function clearOccurrence(opts: { db: Database; scope: Scope; id: string; date: string }) {
  const { db, scope } = opts;
  const item = await findItem(db, scope, opts.id);
  const deleted = await db
    .delete(recurringOverrides)
    .where(and(eq(recurringOverrides.itemId, item.id), eq(recurringOverrides.householdId, scope.householdId), eq(recurringOverrides.date, opts.date)))
    .returning({ id: recurringOverrides.id });
  if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Nothing to undo for that date" });
  if (opts.date < item.nextDate && stepPast(opts.date, item.frequency) === item.nextDate) {
    await db
      .update(recurringItems)
      .set({ nextDate: opts.date })
      .where(and(eq(recurringItems.id, item.id), eq(recurringItems.householdId, scope.householdId)));
  }
  return { id: item.id, date: opts.date };
}

export type MerchantMatch = {
  merchant: string;
  merchantKey: string;
  kind: "expense" | "income";
  /** Transactions found in the last 18 months. */
  count: number;
  lastDate: string;
  /** The latest amount, unsigned. */
  lastAmountCents: number;
  /** What the repeat looks like: the detected rhythm, or null when it isn't regular enough to say. */
  frequency: RecurringFrequency | null;
  /** The next expected date: detected, or a month after the last one. */
  nextDate: string;
  /** Already tracked (or dismissed), so it can't be added again. */
  tracked: boolean;
};

/**
 * Merchants whose name contains `query` and that appear at least twice, for adding one by hand. Reads only
 * transactions in accounts the caller can see (transfers left out) and never reveals who else bought there.
 */
export async function searchMerchants(opts: { db: Database; scope: Scope; today: string; query: string }): Promise<MerchantMatch[]> {
  const { db, scope } = opts;
  const pattern = `%${opts.query.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db
    .select({ date: transactions.date, amountCents: transactions.amountCents, merchant: transactions.merchant })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, scope.householdId),
        inVisibleAccount(scope),
        isNull(transactions.transferId),
        ilike(transactions.merchant, pattern),
        gte(transactions.date, addDays(opts.today, -SEARCH_DAYS)),
      ),
    );
  const items = await db.select().from(recurringItems).where(eq(recurringItems.householdId, scope.householdId));

  const groups = new Map<string, RecurringCandidate[]>();
  for (const row of rows) {
    const key = merchantKey(row.merchant);
    if (key === "" || row.amountCents === 0) continue;
    const groupKey = `${key}|${row.amountCents < 0 ? "expense" : "income"}`;
    const group = groups.get(groupKey);
    if (group) group.push(row);
    else groups.set(groupKey, [row]);
  }

  const matches: MerchantMatch[] = [];
  for (const [groupKey, group] of groups) {
    if (group.length < 2) continue;
    const [key, kind] = groupKey.split("|") as [string, "expense" | "income"];
    const sorted = [...group].sort((a, b) => b.date.localeCompare(a.date));
    const latest = sorted[0]!;
    const detected = detectRecurring(group)[0];
    matches.push({
      merchant: latest.merchant.trim(),
      merchantKey: key,
      kind,
      count: group.length,
      lastDate: latest.date,
      lastAmountCents: Math.abs(latest.amountCents),
      frequency: detected?.frequency ?? null,
      nextDate: detected?.nextDate ?? nextOccurrence(latest.date, "monthly"),
      tracked: items.some((item) => item.kind === kind && keysMatch(item.merchantKey, key)),
    });
  }
  return matches.sort((a, b) => b.count - a.count || a.merchant.localeCompare(b.merchant)).slice(0, 20);
}
