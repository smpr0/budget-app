import { addMonths, monthsBetween, type MonthString } from "./budgets";
import type { Cents } from "./money";

/**
 * Width of a progress or comparison bar as a whole percent (0 to 100) of `max`. Negative or missing values give 0,
 * anything above `max` is capped, and a tiny non-zero value still shows at least 2% so it stays visible.
 */
export function barPercent(value: Cents, max: Cents): number {
  if (!(max > 0) || !(value > 0)) return 0;
  return Math.min(100, Math.max(2, Math.round((value / max) * 100)));
}

/** Reports never span more than this many months (five years). */
export const MAX_REPORT_MONTHS = 60;

/** Every month from `from` to `to`, inclusive. Empty if `to` is before `from`. */
export function monthRange(from: MonthString, to: MonthString): MonthString[] {
  const count = monthsBetween(from, to) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) => addMonths(from, i));
}

/** Date-range presets offered on the Reports page. Every one fits within MAX_REPORT_MONTHS. */
export const REPORT_PRESETS = [
  { id: "3m", label: "3 months" },
  { id: "6m", label: "6 months" },
  { id: "12m", label: "12 months" },
  { id: "ytd", label: "Year to date" },
  { id: "24m", label: "24 months" },
] as const;

export type ReportPresetId = (typeof REPORT_PRESETS)[number]["id"];

/** The inclusive month range a preset covers, ending at `currentMonth`. "Year to date" starts in January. */
export function presetRange(preset: ReportPresetId, currentMonth: MonthString): { from: MonthString; to: MonthString } {
  if (preset === "ytd") return { from: `${currentMonth.slice(0, 4)}-01`, to: currentMonth };
  const months = Number(preset.slice(0, -1));
  return { from: addMonths(currentMonth, -(months - 1)), to: currentMonth };
}

/**
 * Which months get an axis label when only `maxLabels` fit: every Nth month, counted back from the latest so the
 * current month is always labelled. Spacing stays even, unlike letting the chart drop colliding labels.
 */
export function labelledMonths(months: readonly MonthString[], maxLabels: number): MonthString[] {
  const stride = Math.max(1, Math.ceil(months.length / Math.max(1, maxLabels)));
  return months.filter((_, i) => (months.length - 1 - i) % stride === 0);
}

export type NetWorthAccount = {
  isLiability: boolean;
  /** Opening balance plus every transaction dated before the first month in the report. */
  balanceBeforeCents: Cents;
  /** Sum of the account's transactions in each month. Missing months count as zero. */
  changeByMonth: Readonly<Record<MonthString, Cents>>;
};

export type NetWorthPoint = { month: MonthString; assetsCents: Cents; liabilitiesCents: Cents; netWorthCents: Cents };

/**
 * Net worth at the end of each month. Assets and liabilities follow the account type, matching the Accounts page
 * (liabilities are <= 0 when money is owed). An account with no activity in the range stays flat at its balance.
 */
export function netWorthSeries(accounts: readonly NetWorthAccount[], months: readonly MonthString[]): NetWorthPoint[] {
  const balances = accounts.map((account) => account.balanceBeforeCents);
  return months.map((month) => {
    let assetsCents = 0;
    let liabilitiesCents = 0;
    accounts.forEach((account, i) => {
      balances[i]! += account.changeByMonth[month] ?? 0;
      if (account.isLiability) liabilitiesCents += balances[i]!;
      else assetsCents += balances[i]!;
    });
    return { month, assetsCents, liabilitiesCents, netWorthCents: assetsCents + liabilitiesCents };
  });
}

export type CashFlowPoint = { month: MonthString; incomeCents: Cents; spentCents: Cents; netCents: Cents };

/** One point per month: money in, money out (positive numbers), and the difference. Months with no data are zero. */
export function cashFlowSeries(
  rows: readonly { month: MonthString; incomeCents: Cents; spentCents: Cents }[],
  months: readonly MonthString[],
): CashFlowPoint[] {
  const byMonth = new Map<MonthString, { incomeCents: Cents; spentCents: Cents }>();
  for (const row of rows) {
    const existing = byMonth.get(row.month) ?? { incomeCents: 0, spentCents: 0 };
    byMonth.set(row.month, {
      incomeCents: existing.incomeCents + row.incomeCents,
      spentCents: existing.spentCents + row.spentCents,
    });
  }
  return months.map((month) => {
    const { incomeCents, spentCents } = byMonth.get(month) ?? { incomeCents: 0, spentCents: 0 };
    return { month, incomeCents, spentCents, netCents: incomeCents - spentCents };
  });
}

/**
 * Keeps a ranked spending list readable: the biggest `maxItems - 1` categories stay as they are and the rest are
 * folded into one "Other" total. If everything already fits, nothing is folded.
 */
export function foldSpending<T extends { spentCents: Cents }>(
  items: readonly T[],
  maxItems: number,
): { shown: T[]; other: { spentCents: Cents; count: number } | null } {
  if (items.length <= maxItems) return { shown: [...items], other: null };
  const keep = Math.max(0, maxItems - 1);
  const rest = items.slice(keep);
  return {
    shown: items.slice(0, keep),
    other: { spentCents: rest.reduce((sum, item) => sum + item.spentCents, 0), count: rest.length },
  };
}

export type SpendingRow<Id = string | null> = { categoryId: Id; totalCents: Cents };
export type SpendingItem<Id = string | null> = { categoryId: Id; spentCents: Cents };

/**
 * Turns signed per-category totals (spending is negative) into a ranked list of what was spent, biggest first.
 * Categories with no net spending (including ones where refunds outweigh purchases) are left out. `exclude` drops
 * categories that aren't spending, such as income. Ties keep a stable order by category id.
 */
export function rankSpending<Id extends string | null>(
  totals: readonly SpendingRow<Id>[],
  exclude: ReadonlySet<Id> = new Set(),
): { items: SpendingItem<Id>[]; totalSpentCents: Cents } {
  const items = totals
    .filter((row) => !exclude.has(row.categoryId) && row.totalCents < 0)
    .map((row) => ({ categoryId: row.categoryId, spentCents: -row.totalCents }))
    .sort((a, b) => b.spentCents - a.spentCents || String(a.categoryId).localeCompare(String(b.categoryId)));
  return { items, totalSpentCents: items.reduce((sum, item) => sum + item.spentCents, 0) };
}
