import { addMonths, monthEndDate, monthOf, type MonthString } from "./budgets";
import { addDays, daysBetween, type DateString } from "./dates";
import type { Cents } from "./money";

/** Every widget the dashboard can show, in the order a new person sees them. */
export const DASHBOARD_WIDGET_IDS = [
  "transactions",
  "weekly_recap",
  "budget",
  "investments",
  "goals",
  "recurring",
  "spending_trend",
  "net_worth",
  "getting_started",
] as const;

export type DashboardWidgetId = (typeof DASHBOARD_WIDGET_IDS)[number];

export type DashboardWidgetInfo = {
  label: string;
  defaultEnabled: boolean;
  /** Roughly how tall the widget is, so the two columns come out about even. */
  weight: number;
};

export const DASHBOARD_WIDGETS: Record<DashboardWidgetId, DashboardWidgetInfo> = {
  transactions: { label: "Transactions", defaultEnabled: true, weight: 6 },
  weekly_recap: { label: "Weekly Recap", defaultEnabled: true, weight: 4 },
  budget: { label: "Budget", defaultEnabled: true, weight: 5 },
  investments: { label: "Investments", defaultEnabled: true, weight: 5 },
  goals: { label: "Savings goals", defaultEnabled: true, weight: 5 },
  recurring: { label: "Recurring transactions", defaultEnabled: true, weight: 3 },
  spending_trend: { label: "Spending trend", defaultEnabled: true, weight: 5 },
  net_worth: { label: "Net worth", defaultEnabled: true, weight: 5 },
  getting_started: { label: "Getting started guide", defaultEnabled: false, weight: 4 },
};

/** One widget in a person's dashboard layout: the list order is the display order. */
export type DashboardLayoutItem = { id: DashboardWidgetId; enabled: boolean };

const isWidgetId = (value: unknown): value is DashboardWidgetId => typeof value === "string" && (DASHBOARD_WIDGET_IDS as readonly string[]).includes(value);

/** What a person who never customized sees: every widget in the default order, all on except the getting started guide. */
export function defaultDashboardLayout(): DashboardLayoutItem[] {
  return DASHBOARD_WIDGET_IDS.map((id) => ({ id, enabled: DASHBOARD_WIDGETS[id].defaultEnabled }));
}

/**
 * Turns whatever was stored into a complete, valid layout: unknown widgets and repeats are dropped, a malformed entry
 * is ignored, and a widget added since the layout was saved shows up at the end with its default setting. Anything
 * that isn't a list gives the default layout.
 */
export function mergeDashboardLayout(saved: unknown): DashboardLayoutItem[] {
  if (!Array.isArray(saved)) return defaultDashboardLayout();
  const seen = new Set<DashboardWidgetId>();
  const merged: DashboardLayoutItem[] = [];
  for (const entry of saved) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, enabled } = entry as { id?: unknown; enabled?: unknown };
    if (!isWidgetId(id) || seen.has(id) || typeof enabled !== "boolean") continue;
    seen.add(id);
    merged.push({ id, enabled });
  }
  for (const item of defaultDashboardLayout()) if (!seen.has(item.id)) merged.push(item);
  return merged;
}

/** True when `layout` lists every widget exactly once (what the server accepts when saving). */
export function isCompleteDashboardLayout(layout: readonly { id: string; enabled: boolean }[]): boolean {
  return layout.length === DASHBOARD_WIDGET_IDS.length && new Set(layout.map((item) => item.id)).size === layout.length && layout.every((item) => isWidgetId(item.id));
}

/** The widgets to show, in order. */
export function visibleWidgets(layout: readonly DashboardLayoutItem[]): DashboardWidgetId[] {
  return layout.filter((item) => item.enabled).map((item) => item.id);
}

/** A copy of the layout with one widget turned on or off. */
export function setWidgetEnabled(layout: readonly DashboardLayoutItem[], id: DashboardWidgetId, enabled: boolean): DashboardLayoutItem[] {
  return layout.map((item) => (item.id === id ? { ...item, enabled } : item));
}

/** A copy of the layout with the widget at `from` moved to position `to` (both clamped into the list). */
export function moveWidget(layout: readonly DashboardLayoutItem[], from: number, to: number): DashboardLayoutItem[] {
  if (from < 0 || from >= layout.length) return [...layout];
  const next = [...layout];
  const [moved] = next.splice(from, 1);
  next.splice(Math.min(Math.max(to, 0), next.length), 0, moved!);
  return next;
}

/**
 * Splits the shown widgets into a left and a right column: the first ones go left, the rest right, cut where the two
 * columns come out closest in height. Stacked (left then right) they are in the chosen order, which is what a phone
 * shows. With one widget the right column is empty.
 */
export function splitColumns(ids: readonly DashboardWidgetId[]): [DashboardWidgetId[], DashboardWidgetId[]] {
  const total = ids.reduce((sum, id) => sum + DASHBOARD_WIDGETS[id].weight, 0);
  let best = ids.length;
  let bestGap = Infinity;
  let left = 0;
  for (let cut = 0; cut <= ids.length; cut++) {
    const gap = Math.abs(total - 2 * left);
    // Strictly better only, so a tie keeps more on the left.
    if (gap < bestGap) {
      bestGap = gap;
      best = cut;
    }
    if (cut < ids.length) left += DASHBOARD_WIDGETS[ids[cut]!].weight;
  }
  // A lone widget stays on the left; with two or more, both columns get at least one.
  const cut = ids.length >= 2 ? Math.min(Math.max(best, 1), ids.length - 1) : ids.length;
  return [ids.slice(0, cut), ids.slice(cut)];
}

// ---------------------------------------------------------------------------------------------------------------------
// Weeks
// ---------------------------------------------------------------------------------------------------------------------

/** Weeks run Sunday to Saturday. The day of the week of a date: 0 is Sunday. */
export function dayOfWeek(date: DateString): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** The Sunday that starts the week containing `date`. */
export function weekStart(date: DateString): DateString {
  return addDays(date, -dayOfWeek(date));
}

/** The last full week (Sunday to Saturday) before `today`, and the one before it, for comparing. */
export function recapWeeks(today: DateString): { from: DateString; to: DateString; previousFrom: DateString; previousTo: DateString } {
  const from = addDays(weekStart(today), -7);
  return { from, to: addDays(from, 6), previousFrom: addDays(from, -7), previousTo: addDays(from, -1) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Net worth by day
// ---------------------------------------------------------------------------------------------------------------------

export type DailyNetWorthAccount = {
  isLiability: boolean;
  /** Opening balance plus every transaction dated before the first day of the series. */
  balanceBeforeCents: Cents;
  /** Sum of the account's transactions on each day. Missing days count as zero. */
  changeByDate: Readonly<Record<DateString, Cents>>;
};

export type DailyNetWorthPoint = { date: DateString; assetsCents: Cents; liabilitiesCents: Cents; netWorthCents: Cents };

/** Net worth at the end of each day from `from` to `to` inclusive (empty if `to` is before `from`). */
export function netWorthDailySeries(accounts: readonly DailyNetWorthAccount[], from: DateString, to: DateString): DailyNetWorthPoint[] {
  const balances = accounts.map((account) => account.balanceBeforeCents);
  const days = daysBetween(from, to) + 1;
  const points: DailyNetWorthPoint[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    let assetsCents = 0;
    let liabilitiesCents = 0;
    accounts.forEach((account, index) => {
      balances[index]! += account.changeByDate[date] ?? 0;
      if (account.isLiability) liabilitiesCents += balances[index]!;
      else assetsCents += balances[index]!;
    });
    points.push({ date, assetsCents, liabilitiesCents, netWorthCents: assetsCents + liabilitiesCents });
  }
  return points;
}

/** The ranges the net worth widget offers: how many months back, counted from today. */
export const NET_WORTH_RANGES = [
  { id: "1m", label: "1 month", months: 1 },
  { id: "3m", label: "3 months", months: 3 },
  { id: "6m", label: "6 months", months: 6 },
  { id: "1y", label: "1 year", months: 12 },
] as const;

export type NetWorthRangeId = (typeof NET_WORTH_RANGES)[number]["id"];

/** First day of a range ending `today`: the same day `months` months earlier, so "1 month" on Oct 22 starts Sep 22. */
export function netWorthRangeStart(range: NetWorthRangeId, today: DateString): DateString {
  const months = NET_WORTH_RANGES.find((item) => item.id === range)!.months;
  const thisMonth = monthOf(today);
  const target = addMonths(thisMonth, -months);
  const day = Number(today.slice(8, 10));
  const lastDay = Number(monthEndDate(target).slice(8, 10));
  return `${target}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

/**
 * A change as a percentage of where it started, rounded to one decimal. Null when there is nothing to compare with
 * (the starting amount is zero). Measured against the size of the starting amount, so a rise from -100 to -50 is +50%.
 */
export function percentChange(fromCents: Cents, toCents: Cents): number | null {
  if (fromCents === 0) return null;
  return Math.round(((toCents - fromCents) / Math.abs(fromCents)) * 1000) / 10;
}

// ---------------------------------------------------------------------------------------------------------------------
// Spending trend: this month against last month, day by day
// ---------------------------------------------------------------------------------------------------------------------

export type SpendingTrendPoint = {
  day: number;
  /** Spent so far this month by the end of this day; null for days that haven't happened yet. */
  thisMonthCents: Cents | null;
  /** Spent last month by the end of this day; null past the end of a shorter last month. */
  lastMonthCents: Cents | null;
};

/**
 * Running spending for each day of the month, with last month's alongside. `rows` is spending per date (positive
 * numbers, any dates; only the two months matter). Days after `today` have no value for this month.
 */
export function spendingTrendSeries(rows: readonly { date: DateString; spentCents: Cents }[], today: DateString): SpendingTrendPoint[] {
  const month = monthOf(today);
  const lastMonth = addMonths(month, -1);
  const perDay = (m: MonthString) => {
    const totals = new Map<number, Cents>();
    for (const row of rows) {
      if (monthOf(row.date) === m) totals.set(Number(row.date.slice(8, 10)), (totals.get(Number(row.date.slice(8, 10))) ?? 0) + row.spentCents);
    }
    return totals;
  };
  const thisDays = perDay(month);
  const lastDays = perDay(lastMonth);
  const thisLength = Number(monthEndDate(month).slice(8, 10));
  const lastLength = Number(monthEndDate(lastMonth).slice(8, 10));
  const todayDay = Number(today.slice(8, 10));

  let thisTotal = 0;
  let lastTotal = 0;
  return Array.from({ length: Math.max(thisLength, lastLength) }, (_, i) => {
    const day = i + 1;
    thisTotal += thisDays.get(day) ?? 0;
    lastTotal += lastDays.get(day) ?? 0;
    return {
      day,
      thisMonthCents: day <= todayDay && day <= thisLength ? thisTotal : null,
      lastMonthCents: day <= lastLength ? lastTotal : null,
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Getting started guide
// ---------------------------------------------------------------------------------------------------------------------

export type GettingStartedFacts = {
  accounts: number;
  transactions: number;
  budgets: number;
  goals: number;
  trackedRecurring: number;
};

export type GettingStartedStep = { id: string; title: string; description: string; href: string; done: boolean };

/** The first steps in the app, each marked done once the person has data for it. */
export function gettingStartedSteps(facts: GettingStartedFacts): GettingStartedStep[] {
  return [
    { id: "account", title: "Add an account", description: "Add a bank account, card or loan, or link a bank.", href: "/accounts", done: facts.accounts > 0 },
    { id: "transactions", title: "Add transactions", description: "Enter them by hand or import a CSV.", href: "/transactions", done: facts.transactions > 0 },
    { id: "budget", title: "Set a budget", description: "Pick a monthly amount for a spending category.", href: "/budget", done: facts.budgets > 0 },
    { id: "recurring", title: "Track a recurring bill", description: "Confirm a bill or subscription we found, or add one.", href: "/recurring", done: facts.trackedRecurring > 0 },
    { id: "goal", title: "Create a savings goal", description: "Give it a target and link the accounts you save in.", href: "/goals", done: facts.goals > 0 },
  ];
}
