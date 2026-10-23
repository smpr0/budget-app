import { addMonths, type MonthString } from "./budgets";
import { addDays, addMonthsToDate, daysBetween, monthBounds, type DateString } from "./dates";
import type { Cents } from "./money";
import {
  FREQUENCY_LABELS,
  intervalDays,
  keysMatch,
  MATCH_AMOUNT_TOLERANCE,
  MATCH_DAYS,
  merchantKey,
  OVERDUE_AFTER_DAYS,
  type RecurringCandidate,
  type RecurringFrequency,
  type RecurringKind,
} from "./recurring";

// The Recurring page's month view, calendar, grouped list and filters. Pure like recurring.ts: no database, no clock
// (callers pass `today`), so web and phone can share it.


// ---- Which dates an item falls on -----------------------------------------------------------------------------------

export type OccurrenceSource = {
  frequency: RecurringFrequency;
  /** The expected date of the next payment: every other date is counted from it, forwards and backwards. */
  nextDate: DateString;
  /** No occurrence is generated before this date (null: no limit). */
  startDate: DateString | null;
};

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (month: MonthString) => Number(addDays(addMonthsToDate(`${month}-01`, 1), -1).slice(8, 10));
const monthIndex = (month: MonthString) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

/** The next month, "2026-12" for "2026-11". */

/**
 * The dates an item falls on in a month, counted from its next date:
 * - weekly and every 2 weeks: every 7 or 14 days, so a month holds 4 or 5 weekly dates and 2 or 3 fortnightly ones;
 * - twice a month: the next date's day and the day 15 days apart from it (day 5 and 20; day 15 and 30), clamped to
 *   the end of a short month;
 * - monthly: the same day each month (clamped: the 31st is the 30th or 28th in short months);
 * - every 3 months and yearly: only in their months (the same month of the year, or every third month).
 * Dates before `startDate` are left out.
 */
export function occurrenceDates(item: OccurrenceSource, month: MonthString): DateString[] {
  const { nextDate, frequency } = item;
  const first = `${month}-01`;
  const end = addDays(addMonthsToDate(first, 1), -1);
  const anchorMonth = nextDate.slice(0, 7);
  const anchorDay = Number(nextDate.slice(8, 10));
  const monthsApart = monthIndex(month) - monthIndex(anchorMonth);
  const clamp = (day: number) => `${month}-${pad(Math.min(day, lastDay(month)))}`;

  let dates: DateString[];
  switch (frequency) {
    case "weekly":
    case "biweekly": {
      const step = frequency === "weekly" ? 7 : 14;
      const offset = daysBetween(nextDate, first);
      // The first anchor + k * step on or after the 1st (k may be negative).
      let date = addDays(nextDate, Math.ceil(offset / step) * step);
      dates = [];
      for (; date <= end; date = addDays(date, step)) dates.push(date);
      break;
    }
    case "semimonthly": {
      const low = anchorDay <= 15 ? anchorDay : anchorDay - 15;
      dates = [...new Set([clamp(low), clamp(low + 15)])].sort();
      break;
    }
    case "monthly":
      dates = [clamp(anchorDay)];
      break;
    case "quarterly":
      dates = monthsApart % 3 === 0 ? [clamp(anchorDay)] : [];
      break;
    case "yearly":
      dates = monthsApart % 12 === 0 ? [clamp(anchorDay)] : [];
      break;
  }
  return item.startDate ? dates.filter((date) => date >= item.startDate!) : dates;
}

/** Every date an item falls on from `from` to `to`, both included. */
export function occurrencesBetween(item: OccurrenceSource, from: DateString, to: DateString): DateString[] {
  const result: DateString[] = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = addMonths(month, 1)) {
    for (const date of occurrenceDates(item, month)) if (date >= from && date <= to) result.push(date);
  }
  return result;
}

// ---- Credit cards -------------------------------------------------------------------------------------------------

/** Where an item counts in the summary: its own block, or none (a plain transfer between the person's accounts). */
export const RECURRING_GROUPS = ["income", "expense", "credit_card", "transfer"] as const;
export type RecurringGroup = (typeof RECURRING_GROUPS)[number];

export const RECURRING_GROUP_LABELS: Record<RecurringGroup, string> = {
  income: "Income",
  expense: "Expenses",
  credit_card: "Credit cards",
  transfer: "Transfers",
};

export type CardAccount = { name: string; mask: string | null };

/**
 * Which block an item belongs to:
 * - an item whose category is a Transfer is a credit card payment when it pays a credit card (its payee names one of
 *   the person's credit card accounts, by name or by the last digits in "(...7968)", or it is itself charged to a
 *   credit card account), otherwise a plain transfer, which is shown but left out of the three totals;
 * - any other income item is Income, any other expense item is Expenses (a subscription charged to a credit card is
 *   still an expense: the card is only where it is paid from).
 */
export function recurringGroup(item: {
  kind: RecurringKind;
  merchant: string;
  categoryKind: string | null;
  accountType: string | null;
  cards: readonly CardAccount[];
}): RecurringGroup {
  if (item.categoryKind !== "transfer") return item.kind === "income" ? "income" : "expense";
  if (item.kind === "income") return "transfer";
  const key = merchantKey(item.merchant);
  const text = item.merchant.toLowerCase();
  const paysCard = item.cards.some(
    (card) => keysMatch(merchantKey(card.name), key) || (card.mask !== null && card.mask !== "" && text.includes(card.mask.toLowerCase())),
  );
  return paysCard || item.accountType === "credit_card" ? "credit_card" : "transfer";
}

// ---- Status of each occurrence ------------------------------------------------------------------------------------

export type OccurrenceStatus = "paid" | "skipped" | "overdue" | "due" | "upcoming";

/** A person's say-so about one date: marked paid (with when and how much) or skipped. */
export type OccurrenceOverride = { date: DateString; kind: "paid" | "skipped"; paidOn: DateString | null; amountCents: Cents | null };

export type ItemOccurrence = {
  date: DateString;
  status: OccurrenceStatus;
  /** Signed, like the item's expected amount. */
  expectedAmountCents: Cents;
  /** Signed; the payment's amount (or the typed one) when paid, else null. */
  paidAmountCents: Cents | null;
  paidDate: DateString | null;
  /** The paid state came from "Mark as paid" rather than a transaction. */
  manual: boolean;
};

export type OccurrenceInput = OccurrenceSource & {
  merchantKey: string;
  expectedAmountCents: Cents;
};

/** How far before the range the previous date is looked at (so a late payment of it is not taken for the first date in the range). */
export const LOOK_BACK_DAYS = 45;

const sameDirection = (a: Cents, b: Cents) => a !== 0 && b !== 0 && (a < 0) === (b < 0);

/**
 * Status of one date that has no payment: *overdue* from 3 days past it, *due* from 7 days before to 2 days after,
 * otherwise *upcoming* (the same thresholds as `billStatus`).
 */
export function unpaidStatus(date: DateString, today: DateString): "overdue" | "due" | "upcoming" {
  const days = daysBetween(today, date);
  if (days <= -OVERDUE_AFTER_DAYS) return "overdue";
  return days <= 7 ? "due" : "upcoming";
}

/**
 * The occurrences of one item between `from` and `to` with their status. Each date takes at most one transaction and
 * each transaction pays at most one date, matched the way `findPayment` does (same merchant and direction, from 5
 * days early, amount within 20%; late payments count) but stopping before the next date's own window. The person's
 * overrides win: "paid" counts as paid, "skipped" as skipped, whatever the transactions say.
 *
 * One earlier interval is looked at too, so a late payment of the date before `from` isn't taken for this month's.
 */
export function itemOccurrences(
  item: OccurrenceInput,
  range: { from: DateString; to: DateString },
  today: DateString,
  transactions: readonly RecurringCandidate[],
  overrides: readonly OccurrenceOverride[],
): ItemOccurrence[] {
  const lookBack = addDays(range.from, -Math.min(intervalDays(item.frequency), LOOK_BACK_DAYS));
  const dates = occurrencesBetween(item, lookBack, range.to);
  const pool = transactions
    .filter((c) => keysMatch(merchantKey(c.merchant), item.merchantKey) && sameDirection(c.amountCents, item.expectedAmountCents))
    .sort((a, b) => a.date.localeCompare(b.date));
  const used = new Set<RecurringCandidate>();
  const tolerance = MATCH_AMOUNT_TOLERANCE * Math.abs(item.expectedAmountCents);
  const byDate = new Map(overrides.map((o) => [o.date, o]));

  const result: ItemOccurrence[] = [];
  dates.forEach((date, i) => {
    const override = byDate.get(date);
    const base = { date, expectedAmountCents: item.expectedAmountCents };
    let occurrence: ItemOccurrence;
    if (override?.kind === "skipped") {
      occurrence = { ...base, status: "skipped", paidAmountCents: null, paidDate: null, manual: false };
    } else if (override?.kind === "paid") {
      occurrence = {
        ...base,
        status: "paid",
        paidAmountCents: override.amountCents ?? item.expectedAmountCents,
        paidDate: override.paidOn ?? date,
        manual: true,
      };
    } else {
      const earliest = addDays(date, -MATCH_DAYS);
      const next = dates[i + 1];
      const latest = next ? addDays(next, -MATCH_DAYS - 1) : null;
      let best: RecurringCandidate | null = null;
      for (const c of pool) {
        if (used.has(c) || c.date < earliest || (latest !== null && c.date > latest)) continue;
        if (Math.abs(Math.abs(c.amountCents) - Math.abs(item.expectedAmountCents)) > tolerance) continue;
        if (best === null || Math.abs(daysBetween(date, c.date)) < Math.abs(daysBetween(date, best.date))) best = c;
      }
      if (best) {
        used.add(best);
        occurrence = { ...base, status: "paid", paidAmountCents: best.amountCents, paidDate: best.date, manual: false };
      } else {
        occurrence = { ...base, status: unpaidStatus(date, today), paidAmountCents: null, paidDate: null, manual: false };
      }
    }
    if (date >= range.from && date <= range.to) result.push(occurrence);
  });
  return result;
}

// ---- The month's totals ---------------------------------------------------------------------------------------------

export type MonthRow = {
  group: RecurringGroup;
  status: OccurrenceStatus;
  expectedAmountCents: Cents;
  paidAmountCents: Cents | null;
};

export type MonthGroupTotals = { income: Cents; creditCards: Cents; expenses: Cents };
const EMPTY_TOTALS = (): MonthGroupTotals => ({ income: 0, creditCards: 0, expenses: 0 });
const slot = { income: "income", credit_card: "creditCards", expense: "expenses" } as const;

function addTo(totals: MonthGroupTotals, group: RecurringGroup, cents: Cents) {
  if (group !== "transfer") totals[slot[group]] += Math.abs(cents);
}

export type BlockSummary = { total: Cents; paid: Cents; remaining: Cents };

export type MonthSummary = {
  income: BlockSummary;
  expenses: BlockSummary;
  creditCards: BlockSummary;
  /** Not yet paid (upcoming, due and overdue), by block. Skipped dates are in neither section. */
  upcoming: MonthGroupTotals;
  /** Paid, by block, at the amount actually paid. */
  complete: MonthGroupTotals;
};

/**
 * The strip and the two total bars. A block's total is what the month adds up to (paid dates at what was paid, the
 * rest at what is expected); paid is what has been paid; remaining is what is still expected. Skipped dates count
 * nowhere, and plain transfers are shown in the lists but not counted.
 */
export function summarizeMonth(rows: readonly MonthRow[]): MonthSummary {
  const upcoming = EMPTY_TOTALS();
  const complete = EMPTY_TOTALS();
  for (const row of rows) {
    if (row.status === "skipped") continue;
    if (row.status === "paid") addTo(complete, row.group, row.paidAmountCents ?? row.expectedAmountCents);
    else addTo(upcoming, row.group, row.expectedAmountCents);
  }
  const block = (key: keyof MonthGroupTotals): BlockSummary => ({
    total: complete[key] + upcoming[key],
    paid: complete[key],
    remaining: upcoming[key],
  });
  return { income: block("income"), expenses: block("expenses"), creditCards: block("creditCards"), upcoming, complete };
}

// ---- Wording ------------------------------------------------------------------------------------------------------

/** "1 day", "5 days", "today", "7 days ago": how far a date is from `today`, for the "(â€¦)" next to a date. */
export function relativeDaysLabel(date: DateString, today: DateString): string {
  const days = daysBetween(today, date);
  if (days === 0) return "today";
  const n = Math.abs(days);
  const text = `${n} day${n === 1 ? "" : "s"}`;
  return days < 0 ? `${text} ago` : text;
}

/** The rhythm under a merchant's name: "Every month", "Every 2 weeks", "Twice a month". */
export function frequencyPhrase(frequency: RecurringFrequency): string {
  return { weekly: "Every week", biweekly: "Every 2 weeks", semimonthly: "Twice a month", monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year" }[frequency];
}

/** A status in words, for places where colour alone must not carry it. */
export function occurrenceStatusLabel(status: OccurrenceStatus): string {
  return { paid: "Paid", skipped: "Skipped", overdue: "Overdue", due: "Due soon", upcoming: "Upcoming" }[status];
}

// ---- Calendar -----------------------------------------------------------------------------------------------------

export type CalendarChip = { key: string; label: string; amountCents: Cents; status: OccurrenceStatus };
export type CalendarDay = { date: DateString; day: number; inMonth: boolean; isToday: boolean; chips: CalendarChip[] };

/**
 * The month as weeks (Sunday first) of 7 days. Days outside the month are padding with no chips. Each day lists its
 * items, overdue first, then upcoming and due, then paid, then skipped, and by name within that.
 */
export function buildCalendar(
  month: MonthString,
  today: DateString,
  occurrences: readonly { date: DateString; key: string; label: string; amountCents: Cents; status: OccurrenceStatus }[],
): CalendarDay[][] {
  const first = `${month}-01`;
  const weekday = new Date(`${first}T00:00:00Z`).getUTCDay();
  const gridStart = addDays(first, -weekday);
  const count = Math.ceil((weekday + lastDay(month)) / 7) * 7;
  const rank: Record<OccurrenceStatus, number> = { overdue: 0, due: 1, upcoming: 2, paid: 3, skipped: 4 };

  const byDate = new Map<DateString, CalendarChip[]>();
  for (const o of occurrences) {
    const chips = byDate.get(o.date) ?? [];
    chips.push({ key: o.key, label: o.label, amountCents: o.amountCents, status: o.status });
    byDate.set(o.date, chips);
  }
  const days: CalendarDay[] = Array.from({ length: count }, (_, i) => {
    const date = addDays(gridStart, i);
    const inMonth = date.slice(0, 7) === month;
    const chips = inMonth ? (byDate.get(date) ?? []).sort((a, b) => rank[a.status] - rank[b.status] || a.label.localeCompare(b.label)) : [];
    return { date, day: Number(date.slice(8, 10)), inMonth, isToday: date === today, chips };
  });
  return Array.from({ length: count / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7));
}

// ---- Grouping the full list -------------------------------------------------------------------------------------------

export const RECURRING_GROUP_BY = ["status", "category", "frequency"] as const;
export type RecurringGroupBy = (typeof RECURRING_GROUP_BY)[number];
export const RECURRING_GROUP_BY_LABELS: Record<RecurringGroupBy, string> = {
  status: "By status",
  category: "By category",
  frequency: "By frequency",
};

type Groupable = {
  id: string;
  merchant: string;
  status: "suggested" | "confirmed" | "dismissed";
  frequency: RecurringFrequency;
  nextDate: DateString;
  categoryName: string | null;
};

const FREQUENCY_ORDER: RecurringFrequency[] = ["weekly", "biweekly", "semimonthly", "monthly", "quarterly", "yearly"];

/**
 * The All recurring table as groups. By status: Active (tracked) then Stopped (stop tracking keeps the row). Suggestions
 * are not here: they have their own "Found for you" section. By category: alphabetical, "No category" last. By
 * frequency: from weekly to yearly. Rows inside a group go by next due date, then name.
 */
export function groupRecurring<T extends Groupable>(items: readonly T[], by: RecurringGroupBy): { id: string; label: string; items: T[] }[] {
  const keyOf = (item: T): { id: string; label: string; order: string } => {
    if (by === "status") return item.status === "dismissed" ? { id: "stopped", label: "Stopped", order: "1" } : { id: "active", label: "Active", order: "0" };
    if (by === "category") {
      return item.categoryName
        ? { id: `c:${item.categoryName}`, label: item.categoryName, order: `0${item.categoryName.toLowerCase()}` }
        : { id: "none", label: "No category", order: "1" };
    }
    return { id: item.frequency, label: FREQUENCY_LABELS[item.frequency], order: String(FREQUENCY_ORDER.indexOf(item.frequency)) };
  };
  const groups = new Map<string, { id: string; label: string; order: string; items: T[] }>();
  for (const item of items) {
    if (item.status === "suggested") continue;
    const key = keyOf(item);
    const group = groups.get(key.id) ?? { ...key, items: [] };
    group.items.push(item);
    groups.set(key.id, group);
  }
  return [...groups.values()]
    .sort((a, b) => a.order.localeCompare(b.order))
    .map(({ id, label, items: rows }) => ({
      id,
      label,
      items: rows.sort((a, b) => a.nextDate.localeCompare(b.nextDate) || a.merchant.localeCompare(b.merchant)),
    }));
}

// ---- Filters ------------------------------------------------------------------------------------------------------

export type RecurringFilterState = {
  /** Income, Expense, Credit card (plain transfers match none of them, so they hide while a type is chosen). */
  types: RecurringGroup[];
  accountIds: string[];
  categoryIds: string[];
  frequencies: RecurringFrequency[];
  search: string;
};

export const EMPTY_RECURRING_FILTERS: RecurringFilterState = { types: [], accountIds: [], categoryIds: [], frequencies: [], search: "" };

/** How many choices are selected, for "N filters selected" and the badge on the button. */
export function countRecurringFilters(filters: RecurringFilterState): number {
  return filters.types.length + filters.accountIds.length + filters.categoryIds.length + filters.frequencies.length + (filters.search.trim() ? 1 : 0);
}

/** Whether a row passes the filters: every section that has a choice must match (choices inside one section are "any of"). */
export function matchesRecurringFilters(
  row: { group: RecurringGroup; accountId: string | null; categoryId: string | null; frequency: RecurringFrequency; merchant: string },
  filters: RecurringFilterState,
): boolean {
  const needle = filters.search.trim().toLowerCase();
  return (
    (filters.types.length === 0 || filters.types.includes(row.group)) &&
    (filters.accountIds.length === 0 || (row.accountId !== null && filters.accountIds.includes(row.accountId))) &&
    (filters.categoryIds.length === 0 || (row.categoryId !== null && filters.categoryIds.includes(row.categoryId))) &&
    (filters.frequencies.length === 0 || filters.frequencies.includes(row.frequency)) &&
    (needle === "" || row.merchant.toLowerCase().includes(needle))
  );
}

/** First and last day of a month (both included). */
export function monthDateRange(month: MonthString): { from: DateString; to: DateString } {
  const { start, end } = monthBounds(`${month}-01`);
  return { from: start, to: addDays(end, -1) };
}
