import { bucketKeyOf, bucketRange, drillSeries, type BucketType, type DrillPoint, type DrillRow } from "./drilldown";
import { type FlowCategory, type FlowGroupBy, type FlowItem, type FlowRow, type FlowSide, UNCATEGORIZED_NAME, savingsRate, sharesOf } from "./cash-flow";
import type { Cents } from "./money";

/**
 * What the Reports tabs (Cash flow, Spending, Income) plot: spending and income netted per item, shares that add up to
 * 100, the pie's "Everything else", the treemap's rectangles and the per-bucket trend. Pure functions with tests.
 */

export const REPORT_TABS = [
  { id: "cash-flow", label: "Cash flow" },
  { id: "spending", label: "Spending" },
  { id: "income", label: "Income" },
  { id: "net-worth", label: "Net worth" },
] as const;
export type ReportTabId = (typeof REPORT_TABS)[number]["id"];

export const CASH_FLOW_CHARTS = [
  { id: "trend", label: "Trend bars", description: "Track your behavior over time" },
  { id: "sankey", label: "Sankey", description: "Visualize your cash flow streams" },
] as const;
export type CashFlowChartId = (typeof CASH_FLOW_CHARTS)[number]["id"];

export const SPENDING_CHARTS = [
  { id: "pie", label: "Pie", description: "Your expense breakdown at a glance" },
  { id: "breakdown", label: "Breakdown", description: "Expenses, biggest to smallest" },
  { id: "treemap", label: "Treemap", description: "Proportional category breakdown" },
  { id: "trend", label: "Trend bars", description: "Your spending behavior over time" },
] as const;
export const INCOME_CHARTS = [
  { id: "pie", label: "Pie", description: "Your income breakdown at a glance" },
  { id: "breakdown", label: "Breakdown", description: "Income, biggest to smallest" },
  { id: "treemap", label: "Treemap", description: "Proportional category breakdown" },
  { id: "trend", label: "Trend bars", description: "Your income behavior over time" },
] as const;
export type SpendingChartId = (typeof SPENDING_CHARTS)[number]["id"];

export const BELOW_CHART_VIEWS = [
  { id: "breakdown", label: "Breakdown" },
  { id: "transactions", label: "Transactions" },
] as const;
export type BelowChartViewId = (typeof BELOW_CHART_VIEWS)[number]["id"];

// ---- Classifying money -----------------------------------------------------------------------------------------------

/**
 * Which tab a transaction belongs to: its category's kind decides (so a refund in a spending category is spending that
 * went the other way), and an uncategorized one goes by its sign.
 */
export function rowSide(kind: string | null | undefined, amountCents: Cents): FlowSide {
  if (kind === "income") return "income";
  if (kind === "expense") return "expense";
  return amountCents < 0 ? "expense" : "income";
}

/** Shares of a signed list to one decimal that add up to exactly 100 (largest remainder). Zero total gives zeros. */
export function signedShares(values: readonly number[]): number[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  if (total === 0) return values.map(() => 0);
  const exact = values.map((v) => (v / total) * 1000);
  const floors = exact.map(Math.floor);
  let leftover = 1000 - floors.reduce((sum, f) => sum + f, 0);
  const order = exact.map((value, i) => ({ i, remainder: value - floors[i]! })).sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (let n = 0; leftover > 0 && n < order.length * 2; n++) {
    floors[order[n % order.length]!.i]!++;
    leftover--;
  }
  return floors.map((tenths) => tenths / 10);
}

/**
 * Spending (or income) per category, group or merchant, netted: a refund in a spending category reduces it, and a
 * category whose refunds outweigh its purchases comes out negative and is kept (it sorts last). Uncategorized money
 * counts by its sign only. Shares are of the net total and add up to 100.
 */
export function netByItem(rows: readonly FlowRow[], categories: readonly FlowCategory[], by: FlowGroupBy, side: FlowSide): FlowItem[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const totals = new Map<string, { name: string; cents: Cents }>();
  for (const row of rows) {
    const category = row.categoryId ? byId.get(row.categoryId) : undefined;
    let cents: Cents;
    if (category?.kind === "income") cents = side === "income" ? row.incomeCents - row.spentCents : 0;
    else if (category?.kind === "expense") cents = side === "expense" ? row.spentCents - row.incomeCents : 0;
    else cents = side === "expense" ? row.spentCents : row.incomeCents; // uncategorized (or an unknown category)
    if (cents === 0) continue;

    const [key, name] =
      by === "merchant"
        ? [row.merchant.trim().toLowerCase(), row.merchant.trim() || "Unknown"]
        : by === "group"
          ? [category?.groupId ?? "", category?.groupName ?? UNCATEGORIZED_NAME]
          : [category?.id ?? "", category?.name ?? UNCATEGORIZED_NAME];
    const existing = totals.get(key);
    if (existing) existing.cents += cents;
    else totals.set(key, { name, cents });
  }
  const items = [...totals].map(([key, value]) => ({ key, ...value })).filter((item) => item.cents !== 0);
  items.sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const shares = signedShares(items.map((item) => item.cents));
  return items.map((item, i) => ({ ...item, share: shares[i]! }));
}

export const sumItems = (items: readonly { cents: Cents }[]): Cents => items.reduce((sum, item) => sum + item.cents, 0);

// ---- Pie and treemap -------------------------------------------------------------------------------------------------

export type PieSlice = { key: string; name: string; cents: Cents; share: number; other?: boolean; count?: number };

/**
 * The slices of a pie: positive items only (a pie can't show a negative), the biggest `max` of them and the rest folded
 * into one "Everything else" slice. Shares add up to 100.
 */
export function foldPie(items: readonly { key: string; name: string; cents: Cents }[], max = 12): PieSlice[] {
  const positive = items.filter((item) => item.cents > 0).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const kept = positive.length > max ? positive.slice(0, max) : positive;
  const rest = positive.slice(kept.length);
  const slices: Omit<PieSlice, "share">[] = kept.map(({ key, name, cents }) => ({ key, name, cents }));
  if (rest.length > 0) slices.push({ key: "everything-else", name: "Everything else", cents: sumItems(rest), other: true, count: rest.length });
  const shares = sharesOf(slices.map((slice) => slice.cents));
  return slices.map((slice, i) => ({ ...slice, share: shares[i]! }));
}

export type TreemapTile = { key: string; x: number; y: number; w: number; h: number };

/**
 * A squarified treemap: each positive item gets a rectangle with area proportional to its amount, the rectangles tile
 * the whole width x height box without overlapping, and they come out as close to squares as the order allows.
 */
export function treemapLayout(items: readonly { key: string; cents: Cents }[], width: number, height: number): TreemapTile[] {
  const sorted = items.filter((item) => item.cents > 0).sort((a, b) => b.cents - a.cents);
  const total = sumItems(sorted);
  if (total === 0 || width <= 0 || height <= 0) return [];
  const scale = (width * height) / total;
  const tiles: TreemapTile[] = [];
  let box = { x: 0, y: 0, w: width, h: height };

  // The worst (largest) aspect ratio of a row of areas laid along a side of length `side`.
  const worst = (areas: number[], side: number) => {
    const sum = areas.reduce((a, b) => a + b, 0);
    const max = Math.max(...areas);
    const min = Math.min(...areas);
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };

  let index = 0;
  while (index < sorted.length) {
    const side = Math.min(box.w, box.h);
    const row: { key: string; area: number }[] = [];
    let end = index;
    while (end < sorted.length) {
      const next = { key: sorted[end]!.key, area: sorted[end]!.cents * scale };
      const areas = [...row.map((r) => r.area), next.area];
      if (row.length > 0 && worst(areas, side) > worst(row.map((r) => r.area), side)) break;
      row.push(next);
      end++;
    }
    const rowArea = row.reduce((sum, r) => sum + r.area, 0);
    if (box.w >= box.h) {
      // Lay the row as a column on the left.
      const colWidth = rowArea / box.h;
      let y = box.y;
      for (const r of row) {
        const h = r.area / colWidth;
        tiles.push({ key: r.key, x: box.x, y, w: colWidth, h });
        y += h;
      }
      box = { x: box.x + colWidth, y: box.y, w: box.w - colWidth, h: box.h };
    } else {
      const rowHeight = rowArea / box.w;
      let x = box.x;
      for (const r of row) {
        const w = r.area / rowHeight;
        tiles.push({ key: r.key, x, y: box.y, w, h: rowHeight });
        x += w;
      }
      box = { x: box.x, y: box.y + rowHeight, w: box.w, h: box.h - rowHeight };
    }
    index = end;
  }
  return tiles;
}

// ---- Trend over time -------------------------------------------------------------------------------------------------

/** One category's money on one day (both directions as positive numbers), as the daily query returns it. */
export type FlowDayRow = { date: string; categoryId: string | null; incomeCents: Cents; spentCents: Cents };

export type TrendBucket = {
  key: string;
  label: string;
  axisLabel: string;
  year: number;
  incomeCents: Cents;
  spentCents: Cents;
  netCents: Cents;
  savingsRate: number | null;
  partial: boolean;
  /** Per stack (a category or group): income above zero, expenses below. Only filled by `trendSeries` when asked. */
  stacks: Record<string, { income: Cents; spent: Cents }>;
};

/**
 * Money in and out per bucket across the range, with the net and savings rate, and optionally each bucket split into
 * stacks: the `maxStacks - 1` biggest categories (or groups) over the whole range keep their own stack and the rest
 * fold into "other".
 */
export function trendSeries(
  rows: readonly FlowDayRow[],
  categories: readonly FlowCategory[],
  type: BucketType,
  range: { from: string; to: string },
  today: string,
  options: { stackBy?: "category" | "group"; maxStacks?: number } = {},
): { buckets: TrendBucket[]; stacks: { key: string; name: string }[] } {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const stackOf = (categoryId: string | null) => {
    const category = categoryId ? byId.get(categoryId) : undefined;
    return options.stackBy === "group" ? [category?.groupId ?? "none", category?.groupName ?? UNCATEGORIZED_NAME] : [category?.id ?? "none", category?.name ?? UNCATEGORIZED_NAME];
  };

  // Rank stacks by total volume over the range.
  const volume = new Map<string, { name: string; cents: Cents }>();
  if (options.stackBy) {
    for (const row of rows) {
      const [key, name] = stackOf(row.categoryId);
      const existing = volume.get(key!) ?? { name: name!, cents: 0 };
      existing.cents += row.incomeCents + row.spentCents;
      volume.set(key!, existing);
    }
  }
  const ranked = [...volume].sort((a, b) => b[1].cents - a[1].cents);
  const maxStacks = options.maxStacks ?? 6;
  const kept = ranked.length > maxStacks ? ranked.slice(0, Math.max(1, maxStacks - 1)) : ranked;
  const keptKeys = new Set(kept.map(([key]) => key));
  const stacks = kept.map(([key, value]) => ({ key, name: value.name }));
  if (ranked.length > kept.length) stacks.push({ key: "other", name: "Other" });

  const first = bucketKeyOf(range.from, type);
  const last = bucketKeyOf(range.to, type);
  const sums = new Map<string, TrendBucket["stacks"]>();
  const totals = new Map<string, { income: Cents; spent: Cents }>();
  for (const row of rows) {
    const key = bucketKeyOf(row.date, type);
    const total = totals.get(key) ?? { income: 0, spent: 0 };
    total.income += row.incomeCents;
    total.spent += row.spentCents;
    totals.set(key, total);
    if (options.stackBy) {
      const [stackKey] = stackOf(row.categoryId);
      const target = keptKeys.has(stackKey!) ? stackKey! : "other";
      const bucket = sums.get(key) ?? {};
      const entry = bucket[target] ?? { income: 0, spent: 0 };
      entry.income += row.incomeCents;
      entry.spent += row.spentCents;
      bucket[target] = entry;
      sums.set(key, bucket);
    }
  }

  // Labels, years and the partial flag come from the drill-down buckets, so the two charts agree.
  const frame = drillSeries([], "expense", type, first, last, today);
  const buckets = frame.map((point) => {
    const total = totals.get(point.key) ?? { income: 0, spent: 0 };
    return {
      key: point.key,
      label: point.label,
      axisLabel: point.axisLabel,
      year: point.year,
      incomeCents: total.income,
      spentCents: total.spent,
      netCents: total.income - total.spent,
      savingsRate: savingsRate(total.income, total.spent),
      partial: point.partial,
      stacks: sums.get(point.key) ?? {},
    };
  });
  return { buckets, stacks };
}

/** How many buckets a range holds, so the page can pick a sensible default (and refuse daily bars over years). */
export function bucketCount(type: BucketType, range: { from: string; to: string }): number {
  return bucketRange(type, bucketKeyOf(range.from, type), bucketKeyOf(range.to, type)).length;
}

/** The finest bucket that keeps the chart under about 60 bars. */
export function defaultBucketFor(range: { from: string; to: string }): BucketType {
  for (const type of ["day", "week", "month", "quarter", "year"] as const) {
    if (bucketCount(type, range) <= 62) return type;
  }
  return "year";
}

/**
 * Spending (or income) per bucket for the Spending and Income tabs, as drill-down points: purchases above the line and
 * refunds (or reversals) striped below it. Money is classified like `netByItem`.
 */
export function netTrend(
  rows: readonly FlowDayRow[],
  categories: readonly FlowCategory[],
  side: FlowSide,
  type: BucketType,
  range: { from: string; to: string },
  today: string,
): DrillPoint[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const rowsOnSide: DrillRow[] = [];
  for (const row of rows) {
    const kind = row.categoryId ? byId.get(row.categoryId)?.kind : undefined;
    // Signed like a transaction: spending is negative. Income-kind rows are positive when they are income.
    let amountCents = 0;
    if (kind === "income") amountCents = side === "income" ? row.incomeCents - row.spentCents : 0;
    else if (kind === "expense") amountCents = side === "expense" ? row.incomeCents - row.spentCents : 0;
    else amountCents = side === "expense" ? -row.spentCents : row.incomeCents;
    if (amountCents !== 0) rowsOnSide.push({ date: row.date, amountCents });
  }
  return drillSeries(rowsOnSide, side, type, bucketKeyOf(range.from, type), bucketKeyOf(range.to, type), today);
}
