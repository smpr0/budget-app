import { describe, expect, it } from "vitest";

import { formatDateLong } from "./dates";
import {
  applyTransactionView,
  countPanelFilters,
  currentTransactionView,
  DEFAULT_TRANSACTION_COLUMNS,
  describeDateRange,
  dateRangeForPreset,
  EMPTY_TRANSACTION_FILTERS,
  formatTransactionAmount,
  groupTransactionsByDate,
  hasAnyFilter,
  isDateSort,
  matchDateRangePreset,
  normalizeColumns,
  parseStoredColumns,
  toggleColumn,
  toTransactionQuery,
  UNCATEGORIZED_CATEGORY_ID,
  type TransactionFilterState,
} from "./transaction-view";

const filters = (patch: Partial<TransactionFilterState> = {}): TransactionFilterState => ({ ...EMPTY_TRANSACTION_FILTERS, ...patch });

describe("columns", () => {
  it("defaults to merchant, category, account and amount", () => {
    expect(DEFAULT_TRANSACTION_COLUMNS).toEqual(["merchant", "category", "account", "amount"]);
    expect(normalizeColumns(undefined)).toEqual([...DEFAULT_TRANSACTION_COLUMNS]);
  });
  it("keeps valid ids in table order and drops junk and repeats", () => {
    expect(normalizeColumns(["notes", "amount", "bogus", "amount", "merchant"])).toEqual(["merchant", "notes", "amount"]);
    expect(normalizeColumns([])).toEqual([...DEFAULT_TRANSACTION_COLUMNS]);
    expect(normalizeColumns(["bogus"])).toEqual([...DEFAULT_TRANSACTION_COLUMNS]);
  });
  it("shows and hides a column, but never hides the last one", () => {
    expect(toggleColumn(["merchant", "amount"], "notes")).toEqual(["merchant", "notes", "amount"]);
    expect(toggleColumn(["merchant", "amount"], "amount")).toEqual(["merchant"]);
    expect(toggleColumn(["merchant"], "merchant")).toEqual(["merchant"]);
  });
  it("reads a saved choice and survives bad storage", () => {
    expect(parseStoredColumns('["merchant","date"]')).toEqual(["merchant", "date"]);
    expect(parseStoredColumns(null)).toEqual([...DEFAULT_TRANSACTION_COLUMNS]);
    expect(parseStoredColumns("{not json")).toEqual([...DEFAULT_TRANSACTION_COLUMNS]);
    expect(parseStoredColumns('"merchant"')).toEqual([...DEFAULT_TRANSACTION_COLUMNS]);
  });
});

describe("groupTransactionsByDate", () => {
  const row = (date: string, amountCents: number, extra: Partial<{ transferId: string | null; categoryKind: string | null }> = {}) => ({
    date,
    amountCents,
    transferId: null,
    categoryKind: "expense",
    ...extra,
  });

  it("groups consecutive days and totals the net (in minus out)", () => {
    const groups = groupTransactionsByDate([row("2026-10-22", -40459), row("2026-10-22", -748), row("2026-10-21", 4000), row("2026-10-21", -534), row("2026-10-21", -2140)]);
    expect(groups.map((g) => [g.date, g.label, g.totalCents, g.rows.length])).toEqual([
      ["2026-10-22", "October 22, 2026", -41207, 2],
      ["2026-10-21", "October 21, 2026", 1326, 3],
    ]);
  });
  it("leaves transfers out of the total", () => {
    const [group] = groupTransactionsByDate([row("2026-10-20", -100000, { transferId: "t1" }), row("2026-10-20", 100000, { transferId: "t1" }), row("2026-10-20", -500, { categoryKind: "transfer" }), row("2026-10-20", -1713)]);
    expect(group!.rows).toHaveLength(4);
    expect(group!.totalCents).toBe(-1713);
  });
  it("uses server totals when given, so a day split across pages is exact", () => {
    const [group] = groupTransactionsByDate([row("2026-10-22", -100)], { "2026-10-22": -900 });
    expect(group!.totalCents).toBe(-900);
  });
  it("works for oldest-first order and for no rows", () => {
    expect(groupTransactionsByDate([row("2026-01-01", 1), row("2026-01-02", 2)]).map((g) => g.date)).toEqual(["2026-01-01", "2026-01-02"]);
    expect(groupTransactionsByDate([])).toEqual([]);
  });
  it("only date sorts can be grouped", () => {
    expect(isDateSort("date_desc")).toBe(true);
    expect(isDateSort("date_asc")).toBe(true);
    expect(isDateSort("amount_desc")).toBe(false);
    expect(isDateSort("merchant_asc")).toBe(false);
  });
});

describe("formatTransactionAmount", () => {
  it("shows money out plainly and money in with a plus", () => {
    expect(formatTransactionAmount(-40459)).toBe("$404.59");
    expect(formatTransactionAmount(4000)).toBe("+$40.00");
    expect(formatTransactionAmount(0)).toBe("$0.00");
    expect(formatTransactionAmount(-100000)).toBe("$1,000.00");
  });
});

describe("formatDateLong", () => {
  it("spells out the month", () => {
    expect(formatDateLong("2026-10-22")).toBe("October 22, 2026");
    expect(formatDateLong("2026-03-07")).toBe("March 7, 2026");
    expect(formatDateLong("nope")).toBe("nope");
  });
});

describe("date range presets", () => {
  const today = "2026-10-22";
  it("covers the N days ending today", () => {
    expect(dateRangeForPreset("last7", today)).toEqual({ from: "2026-10-16", to: today });
    expect(dateRangeForPreset("last14", today)).toEqual({ from: "2026-10-09", to: today });
    expect(dateRangeForPreset("last30", today)).toEqual({ from: "2026-09-23", to: today });
  });
  it("covers whole months and years", () => {
    expect(dateRangeForPreset("this_month", today)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(dateRangeForPreset("last_month", today)).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(dateRangeForPreset("this_year", today)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(dateRangeForPreset("last_year", today)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });
  it("handles year boundaries and leap years", () => {
    expect(dateRangeForPreset("last_month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(dateRangeForPreset("this_month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(dateRangeForPreset("last7", "2026-01-03")).toEqual({ from: "2025-12-28", to: "2026-01-03" });
  });
  it("recognises and describes a range", () => {
    expect(matchDateRangePreset({ from: "2026-10-01", to: "2026-10-31" }, today)).toBe("this_month");
    expect(matchDateRangePreset({ from: "2026-10-02", to: "2026-10-31" }, today)).toBeNull();
    expect(describeDateRange({ from: "2026-10-01", to: "2026-10-31" }, today)).toBe("This month");
    expect(describeDateRange({ from: "2026-10-02", to: "2026-10-05" }, today)).toBe("October 2, 2026 – October 5, 2026");
    expect(describeDateRange({ from: "2026-10-02", to: "" }, today)).toBe("From October 2, 2026");
    expect(describeDateRange({ from: "", to: "2026-10-05" }, today)).toBe("Until October 5, 2026");
    expect(describeDateRange({ from: "", to: "" }, today)).toBe("Date");
  });
});

describe("filter state", () => {
  it("counts what the panel summary counts", () => {
    expect(countPanelFilters(EMPTY_TRANSACTION_FILTERS)).toBe(0);
    expect(countPanelFilters(filters({ categoryIds: ["a", "b"], merchants: ["x"], accountIds: ["acc"], other: ["hasNotes"], flow: "income", minAmount: "5", maxAmount: "9" }))).toBe(7);
  });
  it("knows whether anything filters the list", () => {
    expect(hasAnyFilter(EMPTY_TRANSACTION_FILTERS)).toBe(false);
    expect(hasAnyFilter(filters({ search: " x " }))).toBe(true);
    expect(hasAnyFilter(filters({ dateTo: "2026-01-01" }))).toBe(true);
    expect(hasAnyFilter(filters({ search: "  " }))).toBe(false);
  });
  it("round-trips views", () => {
    for (const view of ["all", "uncategorized", "transfers", "spending", "income"] as const) {
      expect(currentTransactionView(applyTransactionView(filters({ accountIds: ["a"] }), view))).toBe(view);
    }
  });
  it("a view replaces the filters it owns and keeps the rest", () => {
    const start = filters({ categoryIds: ["c1"], flow: "income", accountIds: ["a"], other: ["hasNotes", "isTransfer"], dateFrom: "2026-01-01" });
    const next = applyTransactionView(start, "uncategorized");
    expect(next).toMatchObject({ categoryIds: [UNCATEGORIZED_CATEGORY_ID], flow: "all", accountIds: ["a"], other: ["hasNotes"], dateFrom: "2026-01-01" });
    expect(applyTransactionView(start, "all").other).toEqual(["hasNotes"]);
  });
  it("is the all view when other filters are mixed in", () => {
    expect(currentTransactionView(filters({ categoryIds: ["c1"] }))).toBe("all");
    expect(currentTransactionView(filters({ categoryIds: [UNCATEGORIZED_CATEGORY_ID, "c1"] }))).toBe("all");
    expect(currentTransactionView(filters({ flow: "expense", other: ["isTransfer"] }))).toBe("all");
  });
});

describe("toTransactionQuery", () => {
  it("sends nothing for empty filters", () => {
    const query = toTransactionQuery(EMPTY_TRANSACTION_FILTERS, "date_desc");
    expect(Object.values(query).every((value) => value === undefined)).toBe(true);
  });
  it("converts lists, flags, amounts and sort", () => {
    expect(
      toTransactionQuery(filters({ categoryIds: ["c"], merchants: ["Shell"], accountIds: ["a"], flow: "expense", minAmount: "$5.50", maxAmount: "20", other: ["hasNotes", "fromBank"], search: " gas " }), "amount_desc"),
    ).toEqual({
      search: "gas",
      dateFrom: undefined,
      dateTo: undefined,
      categoryIds: ["c"],
      merchants: ["Shell"],
      accountIds: ["a"],
      flow: "expense",
      minAmountCents: 550,
      maxAmountCents: 2000,
      hasNotes: true,
      isSplit: undefined,
      isTransfer: undefined,
      fromBank: true,
      sort: "amount_desc",
    });
  });
  it("maps the review filters, and ignores both at once", () => {
    expect(toTransactionQuery(filters({ other: ["reviewed"] }), "date_desc").reviewed).toBe(true);
    expect(toTransactionQuery(filters({ other: ["needsReview"] }), "date_desc").reviewed).toBe(false);
    expect(toTransactionQuery(filters({ other: ["reviewed", "needsReview"] }), "date_desc").reviewed).toBeUndefined();
    expect(toTransactionQuery(EMPTY_TRANSACTION_FILTERS, "date_desc").reviewed).toBeUndefined();
  });
  it("ignores bad amounts and inverted ranges", () => {
    expect(toTransactionQuery(filters({ minAmount: "abc", maxAmount: "-3" }), "date_desc")).toMatchObject({ minAmountCents: undefined, maxAmountCents: undefined });
    expect(toTransactionQuery(filters({ minAmount: "10", maxAmount: "5" }), "date_desc")).toMatchObject({ minAmountCents: undefined, maxAmountCents: undefined });
    expect(toTransactionQuery(filters({ dateFrom: "2026-02-01", dateTo: "2026-01-01" }), "date_desc")).toMatchObject({ dateFrom: undefined, dateTo: undefined });
  });
});
