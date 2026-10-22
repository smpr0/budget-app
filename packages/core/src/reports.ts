import { addMonths, monthsBetween, type MonthString } from "./budgets";
import type { Cents } from "./money";

/** Reports never span more than this many months (five years). */
export const MAX_REPORT_MONTHS = 60;

/** Every month from `from` to `to`, inclusive. Empty if `to` is before `from`. */
export function monthRange(from: MonthString, to: MonthString): MonthString[] {
  const count = monthsBetween(from, to) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) => addMonths(from, i));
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
