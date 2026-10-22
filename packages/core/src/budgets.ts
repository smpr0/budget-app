import type { Cents } from "./money";

/** A calendar month as "YYYY-MM". */
export type MonthString = string;

/** Rollover only looks back this many months, which bounds the work for very old budgets. */
export const MAX_ROLLOVER_MONTHS = 36;

export function isValidMonthString(value: string): value is MonthString {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

export function addMonths(month: MonthString, count: number): MonthString {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (m - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Whole months from `from` to `to` (negative if `to` is earlier). */
export function monthsBetween(from: MonthString, to: MonthString): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm);
}

/** Last calendar day of a month: "2026-02" -> "2026-02-28". */
export function monthEndDate(month: MonthString): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(year, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** "2026-03" for any date string "2026-03-17". */
export function monthOf(date: string): MonthString {
  return date.slice(0, 7);
}

/** A budget the user set for a category starting in `month`. It stays in effect until a later entry replaces it. */
export type BudgetEntry = { month: MonthString; amountCents: Cents; rollover: boolean };

/** The entry in effect for `month`: the latest one set in or before it. */
export function entryInEffect(entries: readonly BudgetEntry[], month: MonthString): BudgetEntry | null {
  let best: BudgetEntry | null = null;
  for (const entry of entries) {
    if (entry.month <= month && (best === null || entry.month > best.month)) best = entry;
  }
  return best;
}

export type BudgetProgress = {
  /** This month's own budget (before any rollover). */
  budgetCents: Cents;
  /** Unspent (positive) or overspent (negative) money brought in from earlier months. Zero unless rollover is on. */
  carryCents: Cents;
  spentCents: Cents;
  /** budget + carry: what you can spend this month. */
  availableCents: Cents;
  /** available - spent. Negative means overspent. */
  remainingCents: Cents;
  rollover: boolean;
};

/**
 * Budget status for one category in `month`. `spentByMonth` is spending as a positive number (a refund
 * makes it smaller); missing months count as zero. Returns null if no budget is in effect for the month.
 *
 * With rollover on for a month, what is left at its end (or the overspend) moves into the next month.
 * Months without rollover start fresh. Only the last MAX_ROLLOVER_MONTHS months are considered.
 */
export function budgetProgress(
  entries: readonly BudgetEntry[],
  spentByMonth: Readonly<Record<MonthString, Cents>>,
  month: MonthString,
): BudgetProgress | null {
  const current = entryInEffect(entries, month);
  if (!current) return null;

  const first = entries.reduce((min, entry) => (entry.month < min ? entry.month : min), month);
  const start = monthsBetween(first, month) > MAX_ROLLOVER_MONTHS ? addMonths(month, -MAX_ROLLOVER_MONTHS) : first;

  let carry = 0;
  for (let m = start; m < month; m = addMonths(m, 1)) {
    const entry = entryInEffect(entries, m);
    if (!entry) continue;
    carry = entry.rollover ? entry.amountCents + carry - (spentByMonth[m] ?? 0) : 0;
  }

  const spent = spentByMonth[month] ?? 0;
  const carryCents = current.rollover ? carry : 0;
  const availableCents = current.amountCents + carryCents;
  return {
    budgetCents: current.amountCents,
    carryCents,
    spentCents: spent,
    availableCents,
    remainingCents: availableCents - spent,
    rollover: current.rollover,
  };
}
