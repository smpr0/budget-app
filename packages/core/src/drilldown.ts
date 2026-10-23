import { toCsv } from "./csv-write";
import { addDays, formatDateString, isValidDateString } from "./dates";
import { addPeriods, isPartialPeriod, isValidPeriodKey, periodAxisLabel, periodBounds, periodKeyOf, flowPeriodLabel, periodTypeOf, type PeriodKey } from "./cash-flow";
import { formatCentsForInput, type Cents } from "./money";

/**
 * The drill-down page for one category, group or merchant: its money per day, week, month, quarter or year, the
 * statistics of a chosen period and its transaction list. Pure functions: the API reads rows, this decides buckets,
 * sums and order.
 */

export const BUCKET_TYPES = ["day", "week", "month", "quarter", "year"] as const;
export type BucketType = (typeof BUCKET_TYPES)[number];

/**
 * A bucket's key: the date for a day, the Monday for a week, and the same keys as a Cash Flow period for the rest
 * ("2026-10", "2026-Q4", "2026"). Weeks run Monday to Sunday.
 */
export type BucketKey = string;

/** Whether `key` is a proper key for the bucket type (a week must be given by its Monday). */
export function isValidBucketKey(type: BucketType, key: string): boolean {
  if (type === "day") return isValidDateString(key);
  if (type === "week") return isValidDateString(key) && weekStart(key) === key;
  return isValidPeriodKey(key) && periodTypeOf(key) === type;
}

/** The Monday on or before a date. */
export function weekStart(date: string): string {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(date, -weekday);
}

export function bucketKeyOf(date: string, type: BucketType): BucketKey {
  if (type === "day") return date;
  if (type === "week") return weekStart(date);
  return periodKeyOf(date, type);
}

/** First and last calendar day of a bucket, inclusive. */
export function bucketBounds(type: BucketType, key: BucketKey): { from: string; to: string } {
  if (type === "day") return { from: key, to: key };
  if (type === "week") return { from: key, to: addDays(key, 6) };
  return periodBounds(key);
}

/** The bucket `count` buckets later (earlier if negative). */
export function addBuckets(type: BucketType, key: BucketKey, count: number): BucketKey {
  if (type === "day") return addDays(key, count);
  if (type === "week") return addDays(key, count * 7);
  return addPeriods(key, count);
}

/** Every bucket from `first` to `last`, inclusive; empty if `last` is before `first`. */
export function bucketRange(type: BucketType, first: BucketKey, last: BucketKey): BucketKey[] {
  const keys: BucketKey[] = [];
  // Keys of one type sort as text, so a lexical compare is a chronological one.
  for (let key = first, guard = 0; key <= last && guard < 1000; key = addBuckets(type, key, 1), guard++) keys.push(key);
  return keys;
}

/** "Oct 22, 2026", "Oct 19 - Oct 25, 2026" (years on both ends if the week spans two), "October 2026", "April - June 2026" or "2025". */
export function bucketLabel(type: BucketType, key: BucketKey): string {
  if (type === "day") return formatDateString(key);
  if (type === "week") {
    const start = formatDateString(key);
    const end = formatDateString(addDays(key, 6));
    return key.slice(0, 4) === addDays(key, 6).slice(0, 4) ? `${start.split(",")[0]} - ${end}` : `${start} - ${end}`;
  }
  return flowPeriodLabel(key as PeriodKey);
}

/** Short axis label: "22" (day of the month), "Oct 19" (week start), "Oct", "Q2" or "2025". */
export function bucketAxisLabel(type: BucketType, key: BucketKey): string {
  if (type === "day") return String(Number(key.slice(8)));
  if (type === "week") return formatDateString(key).split(",")[0]!;
  return periodAxisLabel(key as PeriodKey);
}

export const bucketYear = (key: BucketKey): number => Number(key.slice(0, 4));

/** True while `today` falls inside the bucket. */
export function isPartialBucket(type: BucketType, key: BucketKey, today: string): boolean {
  if (type === "day") return false; // a day's total only changes through edits; it is never drawn dashed
  if (type === "week") return today >= key && today < addDays(key, 6);
  return isPartialPeriod(key, today);
}

// ---- Series ----------------------------------------------------------------------------------------------------------

/** Which direction the page is about: spending (money out is the main bar, credits go below) or income. */
export type DrillSide = "expense" | "income";

export type DrillRow = { date: string; amountCents: Cents };

export type DrillPoint = {
  key: BucketKey;
  label: string;
  axisLabel: string;
  year: number;
  /** Spending (or income) in the bucket: the bar above the zero line. */
  mainCents: Cents;
  /** The opposite direction (refunds and credits for spending): drawn below the zero line. */
  belowCents: Cents;
  partial: boolean;
};

/** One point per bucket from `first` to `last`. Signed row amounts: negative is money out. */
export function drillSeries(rows: readonly DrillRow[], side: DrillSide, type: BucketType, first: BucketKey, last: BucketKey, today: string): DrillPoint[] {
  const sums = new Map<BucketKey, { main: Cents; below: Cents }>();
  for (const row of rows) {
    const key = bucketKeyOf(row.date, type);
    const sum = sums.get(key) ?? { main: 0, below: 0 };
    const outgoing = row.amountCents < 0;
    const isMain = side === "expense" ? outgoing : !outgoing;
    if (isMain) sum.main += Math.abs(row.amountCents);
    else sum.below += Math.abs(row.amountCents);
    sums.set(key, sum);
  }
  return bucketRange(type, first, last).map((key) => {
    const sum = sums.get(key) ?? { main: 0, below: 0 };
    return {
      key,
      label: bucketLabel(type, key),
      axisLabel: bucketAxisLabel(type, key),
      year: bucketYear(key),
      mainCents: sum.main,
      belowCents: sum.below,
      partial: isPartialBucket(type, key, today),
    };
  });
}

/**
 * The average bar, for the dotted line: from the first bucket that has any activity up to the last finished one (the
 * unfinished bucket would pull it down, and empty buckets before the data begins say nothing). Null if there is none.
 */
export function averageMain(points: readonly DrillPoint[]): Cents | null {
  const firstActive = points.findIndex((p) => p.mainCents > 0 || p.belowCents > 0);
  if (firstActive < 0) return null;
  let considered = points.slice(firstActive).filter((p) => !p.partial);
  if (considered.length === 0) considered = points.slice(firstActive);
  return Math.round(considered.reduce((sum, p) => sum + p.mainCents, 0) / considered.length);
}

/** The side a merchant or group is mostly about: income if more came in than went out, else spending. */
export function dominantSide(rows: readonly DrillRow[]): DrillSide {
  const net = rows.reduce((sum, row) => sum + row.amountCents, 0);
  return net > 0 ? "income" : "expense";
}

// ---- Summary and list ------------------------------------------------------------------------------------------------

export type DrillSummary = {
  count: number;
  /** Total spending (or income) in the period; credits reduce it. */
  totalCents: Cents;
  largestCents: Cents | null;
  averageCents: Cents | null;
  firstDate: string | null;
  lastDate: string | null;
};

export function summarizeRows(rows: readonly DrillRow[], side: DrillSide): DrillSummary {
  if (rows.length === 0) return { count: 0, totalCents: 0, largestCents: null, averageCents: null, firstDate: null, lastDate: null };
  const amounts = rows.map((row) => (side === "expense" ? -row.amountCents : row.amountCents));
  const totalCents = amounts.reduce((sum, a) => sum + a, 0);
  const dates = rows.map((row) => row.date).sort();
  return {
    count: rows.length,
    totalCents,
    largestCents: Math.max(...amounts),
    averageCents: Math.round(totalCents / rows.length),
    firstDate: dates[0]!,
    lastDate: dates[dates.length - 1]!,
  };
}

export const DRILL_SORTS = [
  { id: "date-desc", label: "Date, newest first" },
  { id: "date-asc", label: "Date, oldest first" },
  { id: "amount-desc", label: "Amount, largest first" },
  { id: "amount-asc", label: "Amount, smallest first" },
] as const;
export type DrillSort = (typeof DRILL_SORTS)[number]["id"];

/** Sorted copy. Amounts compare by size (ignoring sign); ties fall back to the newest date. */
export function sortRows<T extends DrillRow>(rows: readonly T[], sort: DrillSort): T[] {
  const byDate = (a: T, b: T) => b.date.localeCompare(a.date);
  const size = (row: T) => Math.abs(row.amountCents);
  const sorted = [...rows];
  if (sort === "date-desc") sorted.sort(byDate);
  else if (sort === "date-asc") sorted.sort((a, b) => a.date.localeCompare(b.date));
  else if (sort === "amount-desc") sorted.sort((a, b) => size(b) - size(a) || byDate(a, b));
  else sorted.sort((a, b) => size(a) - size(b) || byDate(a, b));
  return sorted;
}

/** Rows grouped under their dates, in the order the dates first appear, with each day's signed total. */
export function groupRowsByDate<T extends DrillRow>(rows: readonly T[]): { date: string; rows: T[]; totalCents: Cents }[] {
  const groups: { date: string; rows: T[]; totalCents: Cents }[] = [];
  const index = new Map<string, number>();
  for (const row of rows) {
    let i = index.get(row.date);
    if (i === undefined) {
      i = groups.push({ date: row.date, rows: [], totalCents: 0 }) - 1;
      index.set(row.date, i);
    }
    groups[i]!.rows.push(row);
    groups[i]!.totalCents += row.amountCents;
  }
  return groups;
}

/** The period's transactions as a CSV file (see `toCsv`): date, merchant, category, account, amount, notes. */
export function drillRowsToCsv(rows: readonly (DrillRow & { merchant: string; categoryName: string | null; accountName: string; notes: string | null })[]): string {
  return toCsv(
    ["Date", "Merchant", "Category", "Account", "Amount", "Notes"],
    rows.map((row) => [row.date, row.merchant, row.categoryName ?? "Uncategorized", row.accountName, Number(formatCentsForInput(row.amountCents)), row.notes ?? ""]),
  );
}
