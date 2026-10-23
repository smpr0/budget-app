import {
  addDays,
  advanceAfterPayment,
  billStatus,
  detectRecurring,
  findPayment,
  isPossiblyCancelled,
  keysMatch,
  merchantKey,
  priceChange,
  type BillStatus,
  type RecurringCandidate,
  type RecurringGroup,
  type RecurringItemState,
} from "@budget/core";
import { itemDescriber } from "./recurring-month";
import { accounts, and, eq, gte, isNull, ne, recurringItems, sql, transactions, type Database, type Scope } from "@budget/db";

/** How far back a scan reads: about 18 months, enough for a yearly charge to show up three times only after years. */
const SCAN_DAYS = 548;
/** The most missed cycles one scan will catch up on for a single item. */
const MAX_CATCH_UP = 24;

type Item = typeof recurringItems.$inferSelect;

/**
 * SQL: the transaction is in an account that isn't private. Detection ignores private accounts for everyone, so a
 * suggestion can never reveal what is bought there. WHERE clauses only.
 */
const inSharedAccount = (householdId: string) =>
  sql`${transactions.accountId} in (select ${accounts.id} from ${accounts} where ${accounts.householdId} = ${householdId} and ${accounts.isPrivate} = false)`;

const stateOf = (item: Item): RecurringItemState => ({
  merchantKey: item.merchantKey,
  frequency: item.frequency,
  expectedAmountCents: item.expectedAmountCents,
  variable: item.variable,
  lastDate: item.lastDate,
  nextDate: item.nextDate,
});

export type ScanResult = { suggested: number; refreshed: number; followed: number };

/**
 * Looks through the user's transactions (transfers left out) and brings recurring items up to date:
 * - new regular charges and paychecks become "suggested" items (unless they look cancelled already, or the merchant
 *   was dismissed, or the person already tracks it, possibly under a name they typed);
 * - suggestions are refreshed with the latest amount and dates;
 * - confirmed items follow their payments: the last and next date move forward, and a price change is recorded.
 * It only ever changes the user's own rows, and it is safe to run repeatedly.
 */
export async function scanRecurring(opts: { db: Database; scope: Scope; today: string }): Promise<ScanResult> {
  const { db, scope, today } = opts;
  const { householdId } = scope;
  const candidates: RecurringCandidate[] = await db
    .select({ date: transactions.date, amountCents: transactions.amountCents, merchant: transactions.merchant })
    .from(transactions)
    .where(and(eq(transactions.householdId, householdId), inSharedAccount(householdId), isNull(transactions.transferId), gte(transactions.date, addDays(today, -SCAN_DAYS))));
  const items = await db.select().from(recurringItems).where(eq(recurringItems.householdId, householdId));

  const result: ScanResult = { suggested: 0, refreshed: 0, followed: 0 };

  for (const found of detectRecurring(candidates)) {
    const kind = found.expectedAmountCents < 0 ? "expense" : "income";
    const existing = items.find((item) => item.kind === kind && keysMatch(item.merchantKey, found.merchantKey));

    if (!existing) {
      if (isPossiblyCancelled(found, today)) continue;
      const [created] = await db
        .insert(recurringItems)
        .values({
          userId: scope.userId,
          householdId,
          merchantKey: found.merchantKey,
          merchant: found.merchant,
          kind,
          frequency: found.frequency,
          expectedAmountCents: found.expectedAmountCents,
          variable: found.variable,
          startDate: found.firstDate,
          lastDate: found.lastDate,
          nextDate: found.nextDate,
        })
        .returning();
      items.push(created!);
      result.suggested++;
    } else if (existing.status === "suggested") {
      await db
        .update(recurringItems)
        .set({
          merchant: found.merchant,
          frequency: found.frequency,
          expectedAmountCents: found.expectedAmountCents,
          variable: found.variable,
          startDate: found.firstDate,
          lastDate: found.lastDate,
          nextDate: found.nextDate,
        })
        .where(and(eq(recurringItems.id, existing.id), eq(recurringItems.householdId, householdId)));
      result.refreshed++;
    } else if (existing.status === "confirmed" && existing.source === "detected" && (existing.startDate === null || found.firstDate < existing.startDate)) {
      // Older payments than we knew of: the month views reach back to them.
      await db
        .update(recurringItems)
        .set({ startDate: found.firstDate })
        .where(and(eq(recurringItems.id, existing.id), eq(recurringItems.householdId, householdId)));
      existing.startDate = found.firstDate;
    }
    // Confirmed items follow their payments below; dismissed ones are left alone for good.
  }

  for (const item of items.filter((i) => i.status === "confirmed")) {
    let state = stateOf(item);
    let previousAmountCents = item.previousAmountCents;
    let moved = false;

    for (let i = 0; i < MAX_CATCH_UP; i++) {
      const payment = findPayment(state, candidates);
      if (!payment) break;
      const { lastDate, nextDate } = advanceAfterPayment(state, payment);

      let expected = payment.amountCents;
      if (state.variable) {
        // A variable bill's expected amount is the average of its last three payments.
        const sign = payment.amountCents < 0 ? -1 : 1;
        const recent = candidates
          .filter((c) => c.date <= payment.date && (c.amountCents < 0) === (payment.amountCents < 0) && keysMatch(merchantKey(c.merchant), state.merchantKey))
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 3);
        expected = sign * Math.round(recent.reduce((sum, c) => sum + Math.abs(c.amountCents), 0) / recent.length);
      } else if (priceChange(state.expectedAmountCents, payment.amountCents) && previousAmountCents === null) {
        // Remember what it used to cost, until the person has seen the change.
        previousAmountCents = state.expectedAmountCents;
      }

      state = { ...state, expectedAmountCents: expected, lastDate, nextDate };
      moved = true;
    }

    if (moved) {
      await db
        .update(recurringItems)
        .set({
          expectedAmountCents: state.expectedAmountCents,
          lastDate: state.lastDate,
          nextDate: state.nextDate,
          previousAmountCents,
        })
        .where(and(eq(recurringItems.id, item.id), eq(recurringItems.householdId, householdId)));
      result.followed++;
    }
  }

  return result;
}

export type ListedRecurring = Item & {
  /** Only for confirmed items: paid, upcoming, due or overdue. */
  billStatus: BillStatus | null;
  possiblyCancelled: boolean;
  /** Which summary block it counts in (see `recurringGroup`), and the names of its account and category. */
  group: RecurringGroup;
  accountName: string | null;
  categoryName: string | null;
  /** Days until the next one (negative when it is past). */
  daysUntilNext: number;
};

const DAY_MS = 86_400_000;
const daysUntil = (today: string, date: string) => Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);

/** The user's recurring items with their status worked out for `today`: overdue first, then by the next date. */
export async function listRecurring(opts: { db: Database; scope: Scope; today: string; includeDismissed: boolean }): Promise<ListedRecurring[]> {
  const all = await opts.db.select().from(recurringItems).where(eq(recurringItems.householdId, opts.scope.householdId));
  // A bill tied to someone else's private account is not shown.
  const hidden = new Set(
    (
      await opts.db
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.householdId, opts.scope.householdId), eq(accounts.isPrivate, true), ne(accounts.userId, opts.scope.userId)))
    ).map((account) => account.id),
  );
  const rows = all.filter((item) => item.accountId === null || !hidden.has(item.accountId));
  const describe = await itemDescriber(opts.db, opts.scope);
  const rank: Record<string, number> = { overdue: 0, due: 1, upcoming: 2, paid: 3 };
  const group: Record<string, number> = { confirmed: 0, suggested: 1, dismissed: 2 };

  return rows
    .filter((item) => opts.includeDismissed || item.status !== "dismissed")
    .map((item) => {
      const confirmed = item.status === "confirmed";
      return {
        ...item,
        billStatus: confirmed ? billStatus(item, opts.today) : null,
        possiblyCancelled: confirmed && isPossiblyCancelled(item, opts.today),
        ...describe(item),
        daysUntilNext: daysUntil(opts.today, item.nextDate),
      };
    })
    .sort(
      (a, b) =>
        group[a.status]! - group[b.status]! ||
        rank[a.billStatus ?? "upcoming"]! - rank[b.billStatus ?? "upcoming"]! ||
        a.nextDate.localeCompare(b.nextDate) ||
        a.merchant.localeCompare(b.merchant),
    );
}
