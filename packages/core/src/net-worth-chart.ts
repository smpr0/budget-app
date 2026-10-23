import { addMonths, monthEndDate, monthOf, type MonthString } from "./budgets";
import { ACCOUNT_GROUPS, type AccountGroupKey } from "./accounts";
import { addDays, addMonthsToDate, formatMonthShort, type DateString } from "./dates";
import type { Cents } from "./money";
import { monthRange } from "./reports";

// ---------- Ranges (Performance view) ----------

export const NET_WORTH_CHART_RANGES = [
  { id: "1m", label: "1 month", phrase: "in the last month" },
  { id: "3m", label: "3 months", phrase: "in the last 3 months" },
  { id: "6m", label: "6 months", phrase: "in the last 6 months" },
  { id: "ytd", label: "Year to date", phrase: "this year" },
  { id: "1y", label: "1 year", phrase: "in the last year" },
  { id: "all", label: "All time", phrase: "all time" },
] as const;

export type NetWorthChartRangeId = (typeof NET_WORTH_CHART_RANGES)[number]["id"];
export const NET_WORTH_CHART_RANGE_IDS = NET_WORTH_CHART_RANGES.map((range) => range.id) as [NetWorthChartRangeId, ...NetWorthChartRangeId[]];

export type Granularity = "day" | "month";

/**
 * The first and last day a range covers, and whether it gets a point per day or per month. The change over the range
 * is measured against the balance at the end of the day before `from`. Short ranges are daily, long ones monthly, so
 * "All time" never ships every day. "All time" starts at `firstDate` (the first transaction or account), or today.
 */
export function netWorthRange(
  range: NetWorthChartRangeId,
  today: DateString,
  firstDate: DateString | null,
): { from: DateString; to: DateString; granularity: Granularity } {
  const after = (baseline: DateString) => addDays(baseline, 1);
  switch (range) {
    case "1m":
      return { from: after(addMonthsToDate(today, -1)), to: today, granularity: "day" };
    case "3m":
      return { from: after(addMonthsToDate(today, -3)), to: today, granularity: "day" };
    case "6m":
      return { from: after(addMonthsToDate(today, -6)), to: today, granularity: "month" };
    case "1y":
      return { from: after(addMonthsToDate(today, -12)), to: today, granularity: "month" };
    case "ytd":
      return { from: `${today.slice(0, 4)}-01-01`, to: today, granularity: "month" };
    case "all":
      return { from: firstDate && firstDate < today ? firstDate : today, to: today, granularity: "month" };
  }
}

/** Every day from `from` to `to`, inclusive. */
export function dayRange(from: DateString, to: DateString): DateString[] {
  const days: DateString[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** The keys of a series: dates for a daily range, "YYYY-MM" months for a monthly one. */
export function seriesKeys(from: DateString, to: DateString, granularity: Granularity): string[] {
  return granularity === "day" ? dayRange(from, to) : monthRange(monthOf(from), monthOf(to));
}

// ---------- Balances by group over time ----------

export type HistoryAccount = {
  group: AccountGroupKey;
  /** Balance at the end of the day before the range starts. */
  balanceBeforeCents: Cents;
  /** Sum of the account's transactions in each day or month of the range (keyed like the series). */
  changeByKey: Readonly<Record<string, Cents>>;
};

export type GroupTotals = Record<AccountGroupKey, Cents>;

export type GroupedPoint = {
  key: string;
  /** Each group's balance as stored: liabilities are negative. */
  groups: GroupTotals;
  assetsCents: Cents;
  liabilitiesCents: Cents;
  netWorthCents: Cents;
};

const emptyGroups = (): GroupTotals => ({
  credit_cards: 0,
  cash: 0,
  loans: 0,
  other_liabilities: 0,
  investments: 0,
  real_estate: 0,
  other: 0,
});
const SIDE_OF = new Map(ACCOUNT_GROUPS.map((group) => [group.key, group.side]));

/** Balances by group at the end of each key, carrying every account forward from its starting balance. */
export function groupedSeries(accounts: readonly HistoryAccount[], keys: readonly string[]): GroupedPoint[] {
  const balances = accounts.map((account) => account.balanceBeforeCents);
  return keys.map((key) => {
    const groups = emptyGroups();
    accounts.forEach((account, i) => {
      balances[i]! += account.changeByKey[key] ?? 0;
      groups[account.group] += balances[i]!;
    });
    let assetsCents = 0;
    let liabilitiesCents = 0;
    for (const group of ACCOUNT_GROUPS) {
      if (SIDE_OF.get(group.key) === "liability") liabilitiesCents += groups[group.key];
      else assetsCents += groups[group.key];
    }
    return { key, groups, assetsCents, liabilitiesCents, netWorthCents: assetsCents + liabilitiesCents };
  });
}

// ---------- Performance ----------

/** The change and its percent of where it started. Null percent when it started at zero (nothing to compare with). */
export function netWorthChange(baselineCents: Cents, currentCents: Cents): { changeCents: Cents; percent: number | null } {
  const changeCents = currentCents - baselineCents;
  const percent = baselineCents === 0 ? null : Math.round((changeCents / Math.abs(baselineCents)) * 1000) / 10;
  return { changeCents, percent };
}

export type PerformancePoint = { key: string; netWorthCents: Cents; assetsCents: Cents; liabilitiesCents: Cents };

export function netWorthPerformance(
  accounts: readonly HistoryAccount[],
  range: { from: DateString; to: DateString; granularity: Granularity },
) {
  const points: PerformancePoint[] = groupedSeries(accounts, seriesKeys(range.from, range.to, range.granularity)).map(
    ({ key, netWorthCents, assetsCents, liabilitiesCents }) => ({ key, netWorthCents, assetsCents, liabilitiesCents }),
  );
  const baselineCents = accounts.reduce((sum, account) => sum + account.balanceBeforeCents, 0);
  const currentCents = points.length > 0 ? points[points.length - 1]!.netWorthCents : baselineCents;
  return { points, baselineCents, currentCents, ...netWorthChange(baselineCents, currentCents) };
}

// ---------- Breakdown (stacked bars by period) ----------

export const BREAKDOWN_PERIODS = [
  { id: "monthly", label: "Monthly", count: 12 },
  { id: "quarterly", label: "Quarterly", count: 8 },
  { id: "yearly", label: "Yearly", count: 5 },
] as const;

export type BreakdownPeriodId = (typeof BREAKDOWN_PERIODS)[number]["id"];
export const BREAKDOWN_PERIOD_IDS = BREAKDOWN_PERIODS.map((period) => period.id) as [BreakdownPeriodId, ...BreakdownPeriodId[]];

/** The period a month belongs to: itself, its calendar quarter ("2026-Q4") or its year. */
export function periodOf(month: MonthString, period: BreakdownPeriodId): string {
  if (period === "monthly") return month;
  if (period === "yearly") return month.slice(0, 4);
  return `${month.slice(0, 4)}-Q${Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1}`;
}

/** The first and last month of a period key. */
function periodMonths(key: string, period: BreakdownPeriodId): { first: MonthString; last: MonthString } {
  if (period === "monthly") return { first: key, last: key };
  if (period === "yearly") return { first: `${key}-01`, last: `${key}-12` };
  const quarter = Number(key.slice(6));
  const first = `${key.slice(0, 4)}-${String((quarter - 1) * 3 + 1).padStart(2, "0")}`;
  return { first, last: addMonths(first, 2) };
}

export function periodLabel(key: string, period: BreakdownPeriodId): string {
  if (period === "monthly") return formatMonthShort(key);
  if (period === "yearly") return key;
  return `Q${key.slice(6)} ${key.slice(0, 4)}`;
}

/** The first day to load for a breakdown: the start of the earliest of the periods shown. */
export function breakdownFrom(period: BreakdownPeriodId, today: DateString): DateString {
  const { count } = BREAKDOWN_PERIODS.find((p) => p.id === period)!;
  const current = periodOf(monthOf(today), period);
  const stepMonths = period === "monthly" ? 1 : period === "quarterly" ? 3 : 12;
  const { first } = periodMonths(current, period);
  return `${addMonths(first, -(count - 1) * stepMonths)}-01`;
}

export type BreakdownPoint = GroupedPoint & {
  label: string;
  /** The period isn't over yet: its figures are as of today. */
  partial: boolean;
};

/**
 * Stacked-bar data: the balance of each group at the end of each period (the latest month in it, for a quarter or
 * a year), for the periods that fit in `breakdownFrom`. Leading periods before there was any money are dropped
 * (at least one stays). The current period is `partial` unless today is its last day.
 */
export function breakdownSeries(monthly: readonly GroupedPoint[], period: BreakdownPeriodId, today: DateString): BreakdownPoint[] {
  const { count } = BREAKDOWN_PERIODS.find((p) => p.id === period)!;
  const lastByPeriod = new Map<string, GroupedPoint>();
  for (const point of monthly) lastByPeriod.set(periodOf(point.key, period), point);

  const currentKey = periodOf(monthOf(today), period);
  const points = [...lastByPeriod.entries()].slice(-count).map(([key, point]): BreakdownPoint => {
    const partial = key === currentKey && today < monthEndDate(periodMonths(key, period).last);
    return { ...point, key, label: periodLabel(key, period), partial };
  });

  const firstUsed = points.findIndex((point) => ACCOUNT_GROUPS.some((group) => point.groups[group.key] !== 0));
  return firstUsed <= 0 ? points : points.slice(firstUsed);
}
