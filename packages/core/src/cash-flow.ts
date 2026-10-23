import { addMonths, monthEndDate, monthOf, type MonthString } from "./budgets";
import type { Cents } from "./money";

/**
 * The Cash Flow page: money in and out per month, quarter or year, and what a chosen period was made of. Pure
 * functions only: the API reads rows, this decides periods, shares and the Sankey, and the apps just draw it.
 */

export const CASH_FLOW_PERIODS = ["month", "quarter", "year"] as const;
export type CashFlowPeriodType = (typeof CASH_FLOW_PERIODS)[number];

/** "2026-10" (month), "2026-Q4" (quarter) or "2026" (year). */
export type PeriodKey = string;

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;
const QUARTER_KEY = /^(\d{4})-Q([1-4])$/;
const YEAR_KEY = /^(\d{4})$/;

export function isValidPeriodKey(value: string): boolean {
  return MONTH_KEY.test(value) || QUARTER_KEY.test(value) || YEAR_KEY.test(value);
}

export function periodTypeOf(key: PeriodKey): CashFlowPeriodType {
  if (QUARTER_KEY.test(key)) return "quarter";
  if (YEAR_KEY.test(key)) return "year";
  if (MONTH_KEY.test(key)) return "month";
  throw new Error(`Invalid period: ${key}`);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The period of the given type that contains a "YYYY-MM-DD" date. */
export function periodKeyOf(date: string, type: CashFlowPeriodType): PeriodKey {
  const month = monthOf(date);
  const year = month.slice(0, 4);
  if (type === "year") return year;
  if (type === "quarter") return `${year}-Q${Math.floor((Number(month.slice(5)) - 1) / 3) + 1}`;
  return month;
}

/** First and last month of a period. */
export function periodMonths(key: PeriodKey): { first: MonthString; last: MonthString } {
  const type = periodTypeOf(key);
  if (type === "month") return { first: key, last: key };
  const year = key.slice(0, 4);
  if (type === "year") return { first: `${year}-01`, last: `${year}-12` };
  const quarter = Number(key.slice(6));
  return { first: `${year}-${pad(quarter * 3 - 2)}`, last: `${year}-${pad(quarter * 3)}` };
}

/** First and last calendar day of a period, inclusive. */
export function periodBounds(key: PeriodKey): { from: string; to: string } {
  const { first, last } = periodMonths(key);
  return { from: `${first}-01`, to: monthEndDate(last) };
}

/** The period `count` periods later (earlier if negative). */
export function addPeriods(key: PeriodKey, count: number): PeriodKey {
  const type = periodTypeOf(key);
  const { first } = periodMonths(key);
  const step = type === "month" ? 1 : type === "quarter" ? 3 : 12;
  return periodKeyOf(`${addMonths(first, count * step)}-01`, type);
}

/** Every period from `from` to `to`, inclusive. Both must be the same type; empty if `to` is before `from`. */
export function periodRange(from: PeriodKey, to: PeriodKey): PeriodKey[] {
  const keys: PeriodKey[] = [];
  // Keys of one type sort as text, so a lexical compare is a chronological one.
  for (let key = from, guard = 0; key <= to && guard < 1000; key = addPeriods(key, 1), guard++) keys.push(key);
  return keys;
}

/** "October 2026", "April - June 2026" or "2025". */
export function periodLabel(key: PeriodKey): string {
  const type = periodTypeOf(key);
  if (type === "year") return key;
  const { first, last } = periodMonths(key);
  const name = (month: MonthString) => monthName(month);
  if (type === "month") return `${name(first)} ${first.slice(0, 4)}`;
  return `${name(first)} - ${name(last)} ${first.slice(0, 4)}`;
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (month: MonthString) => MONTH_NAMES[Number(month.slice(5)) - 1]!;

/** Short axis label: "Oct", "Q2" or "2025". */
export function periodAxisLabel(key: PeriodKey): string {
  const type = periodTypeOf(key);
  if (type === "year") return key;
  if (type === "quarter") return `Q${key.slice(6)}`;
  return monthName(key).slice(0, 3);
}

export const periodYear = (key: PeriodKey): number => Number(key.slice(0, 4));

/** True while `today` falls inside the period, so its totals are still growing. */
export function isPartialPeriod(key: PeriodKey, today: string): boolean {
  const { from, to } = periodBounds(key);
  return today >= from && today < to;
}

/** Percent with one decimal and no trailing ".0": 57.5 is "57.5%", 57 is "57%". */
export function formatPercent(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

/** Savings as a percent of income, to one decimal. Null when there is no income (the rate has no meaning then). */
export function savingsRate(incomeCents: Cents, spentCents: Cents): number | null {
  if (!(incomeCents > 0)) return null;
  return Math.round(((incomeCents - spentCents) / incomeCents) * 1000) / 10;
}

/** "13.3%", or "No income" when there is nothing to divide by. */
export function savingsRateLabel(incomeCents: Cents, spentCents: Cents): string {
  const rate = savingsRate(incomeCents, spentCents);
  return rate === null ? "No income" : formatPercent(rate);
}

/**
 * Each value's share of the total as a percent to one decimal, rounded so the shares add up to exactly the total
 * share (largest remainder) instead of drifting to 99.9 or 100.1. Values should be non-negative; a zero total gives
 * zeros.
 */
export function sharesOf(values: readonly number[], total = values.reduce((sum, v) => sum + v, 0)): number[] {
  if (!(total > 0)) return values.map(() => 0);
  const exact = values.map((v) => (Math.max(0, v) / total) * 1000);
  const floors = exact.map(Math.floor);
  let leftover = Math.round((values.reduce((sum, v) => sum + Math.max(0, v), 0) / total) * 1000) - floors.reduce((sum, f) => sum + f, 0);
  const order = exact.map((value, i) => ({ i, remainder: value - floors[i]! })).sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (const { i } of order) {
    if (leftover <= 0) break;
    floors[i]!++;
    leftover--;
  }
  return floors.map((tenths) => tenths / 10);
}

export type PeriodPoint = {
  key: PeriodKey;
  label: string;
  axisLabel: string;
  year: number;
  incomeCents: Cents;
  spentCents: Cents;
  savingsCents: Cents;
  /** Percent, or null when there was no income. */
  savingsRate: number | null;
  /** The period contains today: its line segment is drawn dashed because the numbers are not final. */
  partial: boolean;
};

/** One point per period from `first` to `last`: months of data are summed into the period they belong to. */
export function periodSeries(
  monthRows: readonly { month: MonthString; incomeCents: Cents; spentCents: Cents }[],
  first: PeriodKey,
  last: PeriodKey,
  today: string,
): PeriodPoint[] {
  const type = periodTypeOf(first);
  const sums = new Map<PeriodKey, { incomeCents: Cents; spentCents: Cents }>();
  for (const row of monthRows) {
    const key = periodKeyOf(`${row.month}-01`, type);
    const existing = sums.get(key) ?? { incomeCents: 0, spentCents: 0 };
    sums.set(key, { incomeCents: existing.incomeCents + row.incomeCents, spentCents: existing.spentCents + row.spentCents });
  }
  return periodRange(first, last).map((key) => {
    const { incomeCents, spentCents } = sums.get(key) ?? { incomeCents: 0, spentCents: 0 };
    return {
      key,
      label: periodLabel(key),
      axisLabel: periodAxisLabel(key),
      year: periodYear(key),
      incomeCents,
      spentCents,
      savingsCents: incomeCents - spentCents,
      savingsRate: savingsRate(incomeCents, spentCents),
      partial: isPartialPeriod(key, today),
    };
  });
}

/** Where the year changes along the axis: the index of each point that starts a new year, plus the first point. */
export function yearBoundaries(points: readonly { year: number }[]): { index: number; year: number }[] {
  return points.flatMap((point, i) => (i === 0 || points[i - 1]!.year !== point.year ? [{ index: i, year: point.year }] : []));
}

// ---- What a period was made of ---------------------------------------------------------------------------------------

/** Money in and out for one category and merchant over the period (both positive numbers). */
export type FlowRow = { categoryId: string | null; merchant: string; incomeCents: Cents; spentCents: Cents };
export type FlowCategory = { id: string; name: string; groupId: string; groupName: string; /** "income", "expense" or "transfer"; the Reports tabs need it to tell spending from income. */ kind?: string };
/** "both" names each item "Group: Category". */
export type FlowGroupBy = "category" | "group" | "merchant" | "both";
export type FlowSide = "income" | "expense";

export type FlowItem = { key: string; name: string; cents: Cents; /** Percent of the side's total, one decimal. */ share: number };

export const UNCATEGORIZED_NAME = "Uncategorized";

/**
 * The income (or expenses) of a period grouped by category, by category group or by merchant, biggest first with each
 * item's share of the side's total. Ties sort by name so the order is stable.
 */
export function groupFlow(rows: readonly FlowRow[], categories: readonly FlowCategory[], by: FlowGroupBy, side: FlowSide): FlowItem[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const totals = new Map<string, { name: string; cents: Cents }>();
  for (const row of rows) {
    const cents = side === "income" ? row.incomeCents : row.spentCents;
    if (cents <= 0) continue;
    const category = row.categoryId ? byId.get(row.categoryId) : undefined;
    const [key, name] =
      by === "merchant"
        ? [row.merchant.trim().toLowerCase(), row.merchant.trim() || "Unknown"]
        : by === "group"
          ? [category?.groupId ?? "", category?.groupName ?? UNCATEGORIZED_NAME]
          : by === "both"
            ? [category?.id ?? "", category ? `${category.groupName}: ${category.name}` : UNCATEGORIZED_NAME]
            : [category?.id ?? "", category?.name ?? UNCATEGORIZED_NAME];
    const existing = totals.get(key);
    if (existing) existing.cents += cents;
    else totals.set(key, { name, cents });
  }
  const items = [...totals].map(([key, value]) => ({ key, ...value }));
  items.sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const shares = sharesOf(items.map((item) => item.cents));
  return items.map((item, i) => ({ ...item, share: shares[i]! }));
}

export function sumFlow(rows: readonly FlowRow[]): { incomeCents: Cents; spentCents: Cents; savingsCents: Cents; savingsRate: number | null } {
  const incomeCents = rows.reduce((sum, row) => sum + row.incomeCents, 0);
  const spentCents = rows.reduce((sum, row) => sum + row.spentCents, 0);
  return { incomeCents, spentCents, savingsCents: incomeCents - spentCents, savingsRate: savingsRate(incomeCents, spentCents) };
}

// ---- Sankey ----------------------------------------------------------------------------------------------------------

export type SankeyNodeKind = "income" | "expense" | "other-income" | "other-expense" | "center" | "savings" | "deficit";

export type SankeyNode = {
  id: string;
  /** The item this node stands for (a category or group id, or a merchant), if it is one: "Other", savings and the shortfall have none. */
  key?: string;
  name: string;
  kind: SankeyNodeKind;
  /** Left column (money coming in), the middle node, or right column (where it went). */
  column: 0 | 1 | 2;
  cents: Cents;
  /** Percent of the total flowing through the middle, one decimal. */
  share: number;
};
export type SankeyLink = { source: string; target: string; cents: Cents };
export type SankeyData = { nodes: SankeyNode[]; links: SankeyLink[]; totalCents: Cents };

export const SANKEY_CENTER_ID = "center";

/** Keeps the `max - 1` biggest items and folds the rest into one "Other (n)" item. Nothing is folded if all fit. */
function foldItems(items: readonly FlowItem[], max: number): { item: FlowItem; other: boolean }[] {
  if (items.length <= max) return items.map((item) => ({ item, other: false }));
  const keep = Math.max(1, max - 1);
  const rest = items.slice(keep);
  const folded: FlowItem = { key: "other", name: `Other (${rest.length})`, cents: rest.reduce((sum, i) => sum + i.cents, 0), share: 0 };
  return [...items.slice(0, keep).map((item) => ({ item, other: false })), { item: folded, other: true }];
}

/**
 * Nodes and links for the Sankey: income sources on the left flow into one middle node, which flows out to the
 * expense items and to savings on the right. The picture always balances: sources add up to the middle and the middle
 * to expenses plus savings. If more was spent than earned, a "Spent beyond income" source on the left covers the gap,
 * so the shortfall is shown as a deficit instead of being hidden or drawn as negative savings.
 */
export function buildSankey(income: readonly FlowItem[], expenses: readonly FlowItem[], maxPerSide = 10): SankeyData {
  const incomeCents = income.reduce((sum, i) => sum + i.cents, 0);
  const spentCents = expenses.reduce((sum, i) => sum + i.cents, 0);
  const totalCents = Math.max(incomeCents, spentCents);
  if (totalCents <= 0) return { nodes: [], links: [], totalCents: 0 };

  const nodes: SankeyNode[] = [];
  const links: SankeyLink[] = [];
  const add = (node: Omit<SankeyNode, "share">) => nodes.push({ ...node, share: 0 });

  foldItems(income, maxPerSide).forEach(({ item, other }, i) => {
    const id = `in-${i}`;
    add({ id, key: other ? undefined : item.key, name: item.name, kind: other ? "other-income" : "income", column: 0, cents: item.cents });
    links.push({ source: id, target: SANKEY_CENTER_ID, cents: item.cents });
  });
  if (spentCents > incomeCents) {
    const gap = spentCents - incomeCents;
    add({ id: "deficit", name: "Spent beyond income", kind: "deficit", column: 0, cents: gap });
    links.push({ source: "deficit", target: SANKEY_CENTER_ID, cents: gap });
  }

  add({ id: SANKEY_CENTER_ID, name: "Total income", kind: "center", column: 1, cents: totalCents });

  foldItems(expenses, maxPerSide).forEach(({ item, other }, i) => {
    const id = `out-${i}`;
    add({ id, key: other ? undefined : item.key, name: item.name, kind: other ? "other-expense" : "expense", column: 2, cents: item.cents });
    links.push({ source: SANKEY_CENTER_ID, target: id, cents: item.cents });
  });
  if (incomeCents > spentCents) {
    const saved = incomeCents - spentCents;
    add({ id: "savings", name: "Net income", kind: "savings", column: 2, cents: saved });
    links.push({ source: SANKEY_CENTER_ID, target: "savings", cents: saved });
  }

  // Every column adds up to the whole flow, so each node's share is its part of that whole.
  return { nodes: nodes.map((node) => ({ ...node, share: Math.round((node.cents / totalCents) * 1000) / 10 })), links, totalCents };
}

// ---- Filter checkboxes -----------------------------------------------------------------------------------------------

export type FilterCheckState = "checked" | "unchecked" | "indeterminate";

/** A group box over `ids`: checked when all are selected, indeterminate when only some are. An empty group is unchecked. */
export function checkState(ids: readonly string[], selected: ReadonlySet<string>): FilterCheckState {
  const count = ids.filter((id) => selected.has(id)).length;
  return count === 0 ? "unchecked" : count === ids.length ? "checked" : "indeterminate";
}

/** Clicking a box over `ids`: selects them all, or clears them when they were all selected. Returns a new set. */
export function toggleIds(ids: readonly string[], selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  const all = ids.length > 0 && ids.every((id) => next.has(id));
  for (const id of ids) {
    if (all) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** What to send as a filter list: nothing (no filter) when every option is selected, otherwise the selected ones. */
export function selectionToFilter(all: readonly string[], selected: ReadonlySet<string>): string[] | undefined {
  const chosen = all.filter((id) => selected.has(id));
  return chosen.length === all.length ? undefined : chosen;
}

/** Plain text of the values, for "Copy values". One line per node and period totals. */
export function flowAsText(title: string, items: { name: string; cents: Cents; share: number }[], format: (cents: Cents) => string): string {
  return [title, ...items.map((item) => `${item.name}\t${format(item.cents)}\t${formatPercent(item.share)}`)].join("\n");
}
