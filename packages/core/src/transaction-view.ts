import { addDays, formatDateLong, monthBounds, type DateString } from "./dates";
import { formatCents, parseAmountToCents, type Cents } from "./money";

// ---- Sorting -------------------------------------------------------------------------------------------------------

export const TRANSACTION_SORTS = [
  { id: "date_desc", label: "Date (new to old)" },
  { id: "date_asc", label: "Date (old to new)" },
  { id: "amount_desc", label: "Amount (high to low)" },
  { id: "amount_asc", label: "Amount (low to high)" },
  { id: "merchant_asc", label: "Merchant (A to Z)" },
] as const;
export type TransactionSort = (typeof TRANSACTION_SORTS)[number]["id"];
export const DEFAULT_TRANSACTION_SORT: TransactionSort = "date_desc";
export const TRANSACTION_SORT_IDS = TRANSACTION_SORTS.map((sort) => sort.id) as [TransactionSort, ...TransactionSort[]];

/** Only date orders keep a day's rows together, so only they can be grouped under date headings. */
export const isDateSort = (sort: TransactionSort) => sort === "date_desc" || sort === "date_asc";

// ---- Columns -------------------------------------------------------------------------------------------------------

/** In table order: the amount is always the rightmost column. */
export const TRANSACTION_COLUMNS = [
  { id: "merchant", label: "Merchant" },
  { id: "category", label: "Category" },
  { id: "account", label: "Account" },
  { id: "date", label: "Date" },
  { id: "notes", label: "Notes" },
  { id: "edited", label: "Edited by" },
  { id: "amount", label: "Amount" },
] as const;
export type TransactionColumn = (typeof TRANSACTION_COLUMNS)[number]["id"];
export const DEFAULT_TRANSACTION_COLUMNS: readonly TransactionColumn[] = ["merchant", "category", "account", "amount"];

/** The valid column ids in table order, without repeats. Anything unusable (or nothing left) gives the defaults. */
export function normalizeColumns(value: unknown): TransactionColumn[] {
  if (!Array.isArray(value)) return [...DEFAULT_TRANSACTION_COLUMNS];
  const kept = TRANSACTION_COLUMNS.filter((column) => value.includes(column.id)).map((column) => column.id);
  return kept.length > 0 ? kept : [...DEFAULT_TRANSACTION_COLUMNS];
}

/** Shows or hides a column. The last visible column can't be hidden. */
export function toggleColumn(visible: readonly TransactionColumn[], id: TransactionColumn): TransactionColumn[] {
  const next = visible.includes(id) ? visible.filter((column) => column !== id) : [...visible, id];
  return normalizeColumns(next.length === 0 ? visible : next);
}

/** Reads the saved choice (JSON text, or null when nothing is saved or storage is unavailable). */
export function parseStoredColumns(text: string | null): TransactionColumn[] {
  if (text === null) return [...DEFAULT_TRANSACTION_COLUMNS];
  try {
    return normalizeColumns(JSON.parse(text));
  } catch {
    return [...DEFAULT_TRANSACTION_COLUMNS];
  }
}

// ---- Grouping under date headings ----------------------------------------------------------------------------------

export type GroupableTransaction = {
  date: DateString;
  amountCents: Cents;
  transferId: string | null;
  categoryKind: string | null;
};

/** Transfers move money between your own accounts, so they don't count towards a day's total. */
export const countsInDayTotal = (row: Pick<GroupableTransaction, "transferId" | "categoryKind">) =>
  row.transferId === null && row.categoryKind !== "transfer";

export type DateGroup<T> = { date: DateString; label: string; totalCents: Cents; rows: T[] };

/**
 * Groups rows that are already in date order under a heading per day. The total is the day's net (money in minus money
 * out, transfers left out); pass `dayTotals` (from the server, keyed by date) so a day split across pages is exact,
 * otherwise it is summed from the rows given.
 */
export function groupTransactionsByDate<T extends GroupableTransaction>(
  rows: readonly T[],
  dayTotals?: Readonly<Record<string, Cents>>,
): DateGroup<T>[] {
  const groups: DateGroup<T>[] = [];
  const sums = new Map<DateString, Cents>();
  for (const row of rows) {
    if (countsInDayTotal(row)) sums.set(row.date, (sums.get(row.date) ?? 0) + row.amountCents);
    const last = groups[groups.length - 1];
    if (last && last.date === row.date) last.rows.push(row);
    else groups.push({ date: row.date, label: formatDateLong(row.date), totalCents: 0, rows: [row] });
  }
  for (const group of groups) group.totalCents = dayTotals?.[group.date] ?? sums.get(group.date) ?? 0;
  return groups;
}

/**
 * How an amount reads in the list: money out as a plain amount ("$404.59"), money in with a plus ("+$40.00"). Used for
 * rows and for a day's net total.
 */
export function formatTransactionAmount(cents: Cents): string {
  return cents > 0 ? `+${formatCents(cents)}` : formatCents(Math.abs(cents));
}

// ---- Date range presets --------------------------------------------------------------------------------------------

export const DATE_RANGE_PRESETS = [
  { id: "last7", label: "Last 7 days" },
  { id: "last14", label: "Last 14 days" },
  { id: "last30", label: "Last 30 days" },
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "this_year", label: "This year" },
  { id: "last_year", label: "Last year" },
] as const;
export type DateRangePreset = (typeof DATE_RANGE_PRESETS)[number]["id"];
export type DateRange = { from: DateString; to: DateString };

const lastDayOfMonth = (date: DateString) => addDays(monthBounds(date).end, -1);

/**
 * The inclusive dates a preset covers. "Last N days" are the N days ending today; the month and year presets cover the
 * whole calendar period (so "This month" includes days still to come). `today` is passed in: core never reads the clock.
 */
export function dateRangeForPreset(preset: DateRangePreset, today: DateString): DateRange {
  const year = Number(today.slice(0, 4));
  switch (preset) {
    case "last7":
      return { from: addDays(today, -6), to: today };
    case "last14":
      return { from: addDays(today, -13), to: today };
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "this_month":
      return { from: monthBounds(today).start, to: lastDayOfMonth(today) };
    case "last_month": {
      const previous = addDays(monthBounds(today).start, -1);
      return { from: monthBounds(previous).start, to: previous };
    }
    case "this_year":
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    case "last_year":
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

/** The preset a range matches exactly, or null. Lets the Date button say "Last 30 days" instead of two dates. */
export function matchDateRangePreset(range: { from: string; to: string }, today: DateString): DateRangePreset | null {
  return DATE_RANGE_PRESETS.find((p) => {
    const candidate = dateRangeForPreset(p.id, today);
    return candidate.from === range.from && candidate.to === range.to;
  })?.id ?? null;
}

/** Text for the Date button: the preset name, or the dates ("Oct 1, 2026 – Oct 22, 2026", "From …", "Until …"). */
export function describeDateRange(range: { from: string; to: string }, today: DateString): string {
  const preset = matchDateRangePreset(range, today);
  if (preset) return DATE_RANGE_PRESETS.find((p) => p.id === preset)!.label;
  if (range.from && range.to) return `${formatDateLong(range.from)} – ${formatDateLong(range.to)}`;
  if (range.from) return `From ${formatDateLong(range.from)}`;
  if (range.to) return `Until ${formatDateLong(range.to)}`;
  return "Date";
}

// ---- Filter state and the list query -------------------------------------------------------------------------------

/** Id in `categoryIds` for transactions that have no category (same value as the API's `UNCATEGORIZED`). */
export const UNCATEGORIZED_CATEGORY_ID = "none";

export const OTHER_FILTERS = [
  { id: "hasNotes", label: "Has notes" },
  { id: "isSplit", label: "Is split" },
  { id: "isTransfer", label: "Is a transfer" },
  { id: "fromBank", label: "Came from a bank" },
  { id: "reviewed", label: "Reviewed" },
  { id: "needsReview", label: "Needs review" },
] as const;
export type OtherFilter = (typeof OTHER_FILTERS)[number]["id"];

export type TransactionFilterState = {
  search: string;
  dateFrom: string;
  dateTo: string;
  categoryIds: string[];
  merchants: string[];
  accountIds: string[];
  flow: "all" | "expense" | "income";
  /** Typed text ("12.50"); half-typed or invalid values are ignored when building the query. */
  minAmount: string;
  maxAmount: string;
  other: OtherFilter[];
};

export const EMPTY_TRANSACTION_FILTERS: TransactionFilterState = {
  search: "",
  dateFrom: "",
  dateTo: "",
  categoryIds: [],
  merchants: [],
  accountIds: [],
  flow: "all",
  minAmount: "",
  maxAmount: "",
  other: [],
};

/** How many filters the panel's summary counts: each selected item and flag, plus the amount range and money in/out. */
export function countPanelFilters(filters: TransactionFilterState): number {
  return (
    filters.categoryIds.length +
    filters.merchants.length +
    filters.accountIds.length +
    filters.other.length +
    (filters.flow !== "all" ? 1 : 0) +
    (filters.minAmount.trim() || filters.maxAmount.trim() ? 1 : 0)
  );
}

export function hasDateRange(filters: Pick<TransactionFilterState, "dateFrom" | "dateTo">) {
  return filters.dateFrom !== "" || filters.dateTo !== "";
}

export function hasAnyFilter(filters: TransactionFilterState): boolean {
  return countPanelFilters(filters) > 0 || hasDateRange(filters) || filters.search.trim() !== "";
}

export const TRANSACTION_VIEWS = [
  { id: "all", label: "All transactions" },
  { id: "uncategorized", label: "Uncategorized" },
  { id: "transfers", label: "Transfers" },
  { id: "spending", label: "Spending" },
  { id: "income", label: "Income" },
] as const;
export type TransactionView = (typeof TRANSACTION_VIEWS)[number]["id"];

/**
 * Picks a view: clears the category, transfer and money in/out filters it owns and sets its own. Everything else
 * (dates, accounts, search, …) stays.
 */
export function applyTransactionView(filters: TransactionFilterState, view: TransactionView): TransactionFilterState {
  const base: TransactionFilterState = {
    ...filters,
    categoryIds: [],
    flow: "all",
    other: filters.other.filter((flag) => flag !== "isTransfer"),
  };
  switch (view) {
    case "uncategorized":
      return { ...base, categoryIds: [UNCATEGORIZED_CATEGORY_ID] };
    case "transfers":
      return { ...base, other: [...base.other, "isTransfer"] };
    case "spending":
      return { ...base, flow: "expense" };
    case "income":
      return { ...base, flow: "income" };
    case "all":
      return base;
  }
}

/** The view the filters amount to: a view applies only when its own filters are the only ones of those kinds set. */
export function currentTransactionView(filters: TransactionFilterState): TransactionView {
  const transfer = filters.other.includes("isTransfer");
  const categories = filters.categoryIds;
  if (categories.length === 1 && categories[0] === UNCATEGORIZED_CATEGORY_ID && filters.flow === "all" && !transfer) return "uncategorized";
  if (categories.length === 0 && filters.flow === "all" && transfer) return "transfers";
  if (categories.length === 0 && !transfer && filters.flow === "expense") return "spending";
  if (categories.length === 0 && !transfer && filters.flow === "income") return "income";
  return "all";
}

/** The shape of `transaction.list`'s input (without paging), written out here because core can't import the validators. */
export type TransactionQuery = {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  categoryIds?: string[];
  merchants?: string[];
  accountIds?: string[];
  flow?: "expense" | "income";
  minAmountCents?: Cents;
  maxAmountCents?: Cents;
  hasNotes?: true;
  isSplit?: true;
  isTransfer?: true;
  fromBank?: true;
  /** true: reviewed only; false: needs review only. */
  reviewed?: boolean;
  sort?: TransactionSort;
};

/** Turns the filter state into the API query. Invalid or half-typed values and inverted ranges are ignored. */
export function toTransactionQuery(filters: TransactionFilterState, sort: TransactionSort): TransactionQuery {
  const min = filters.minAmount.trim() ? parseAmountToCents(filters.minAmount) : null;
  const max = filters.maxAmount.trim() ? parseAmountToCents(filters.maxAmount) : null;
  const validMin = min !== null && min >= 0 ? min : null;
  const validMax = max !== null && max >= 0 ? max : null;
  const rangeOk = validMin === null || validMax === null || validMin <= validMax;
  const datesOk = !filters.dateFrom || !filters.dateTo || filters.dateFrom <= filters.dateTo;
  const flagged = (flag: OtherFilter) => (filters.other.includes(flag) ? (true as const) : undefined);
  return {
    search: filters.search.trim() || undefined,
    dateFrom: datesOk ? filters.dateFrom || undefined : undefined,
    dateTo: datesOk ? filters.dateTo || undefined : undefined,
    categoryIds: filters.categoryIds.length ? filters.categoryIds : undefined,
    merchants: filters.merchants.length ? filters.merchants : undefined,
    accountIds: filters.accountIds.length ? filters.accountIds : undefined,
    flow: filters.flow === "all" ? undefined : filters.flow,
    minAmountCents: rangeOk && validMin !== null ? validMin : undefined,
    maxAmountCents: rangeOk && validMax !== null ? validMax : undefined,
    hasNotes: flagged("hasNotes"),
    isSplit: flagged("isSplit"),
    isTransfer: flagged("isTransfer"),
    fromBank: flagged("fromBank"),
    // Picking both reviewed and needs review would match nothing, so it means no review filter.
    reviewed: filters.other.includes("reviewed") === filters.other.includes("needsReview") ? undefined : filters.other.includes("reviewed"),
    sort: sort === DEFAULT_TRANSACTION_SORT ? undefined : sort,
  };
}
