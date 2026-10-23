import { describe, expect, it } from "vitest";

import {
  addPeriods,
  buildSankey,
  checkState,
  flowAsText,
  formatPercent,
  groupFlow,
  isPartialPeriod,
  isValidPeriodKey,
  periodAxisLabel,
  periodBounds,
  periodKeyOf,
  periodLabel,
  periodMonths,
  periodRange,
  periodSeries,
  periodTypeOf,
  savingsRate,
  savingsRateLabel,
  selectionToFilter,
  sharesOf,
  sumFlow,
  toggleIds,
  yearBoundaries,
  type FlowCategory,
  type FlowItem,
  type FlowRow,
} from "./cash-flow";

describe("period keys", () => {
  it("buckets a date into its month, quarter and year", () => {
    expect(periodKeyOf("2026-10-22", "month")).toBe("2026-10");
    expect(periodKeyOf("2026-04-01", "quarter")).toBe("2026-Q2");
    expect(periodKeyOf("2026-06-30", "quarter")).toBe("2026-Q2");
    expect(periodKeyOf("2026-07-01", "quarter")).toBe("2026-Q3");
    expect(periodKeyOf("2026-12-31", "quarter")).toBe("2026-Q4");
    expect(periodKeyOf("2026-12-31", "year")).toBe("2026");
  });

  it("knows the type of a key and rejects junk", () => {
    expect(periodTypeOf("2026-10")).toBe("month");
    expect(periodTypeOf("2026-Q1")).toBe("quarter");
    expect(periodTypeOf("2026")).toBe("year");
    expect(() => periodTypeOf("2026-13")).toThrow();
    expect(isValidPeriodKey("2026-Q5")).toBe(false);
    expect(isValidPeriodKey("2026-00")).toBe(false);
    expect(isValidPeriodKey("26")).toBe(false);
  });

  it("gives the first and last day of each period, including leap years", () => {
    expect(periodBounds("2026-10")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(periodBounds("2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(periodBounds("2026-Q2")).toEqual({ from: "2026-04-01", to: "2026-06-30" });
    expect(periodBounds("2026-Q4")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(periodBounds("2025")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(periodMonths("2026-Q3")).toEqual({ first: "2026-07", last: "2026-09" });
  });

  it("steps across year boundaries", () => {
    expect(addPeriods("2026-01", -1)).toBe("2025-12");
    expect(addPeriods("2026-Q1", -1)).toBe("2025-Q4");
    expect(addPeriods("2026-Q4", 1)).toBe("2027-Q1");
    expect(addPeriods("2026", -2)).toBe("2024");
    expect(periodRange("2025-Q3", "2026-Q2")).toEqual(["2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2"]);
    expect(periodRange("2026-03", "2026-01")).toEqual([]);
  });

  it("labels periods like Monarch", () => {
    expect(periodLabel("2026-10")).toBe("October 2026");
    expect(periodLabel("2026-Q2")).toBe("April - June 2026");
    expect(periodLabel("2025")).toBe("2025");
    expect(periodAxisLabel("2026-10")).toBe("Oct");
    expect(periodAxisLabel("2026-Q2")).toBe("Q2");
    expect(periodAxisLabel("2025")).toBe("2025");
  });

  it("is partial only while today is inside the period", () => {
    expect(isPartialPeriod("2026-10", "2026-10-22")).toBe(true);
    expect(isPartialPeriod("2026-10", "2026-10-31")).toBe(false); // the last day is over once it is the last day
    expect(isPartialPeriod("2026-09", "2026-10-22")).toBe(false);
    expect(isPartialPeriod("2026-11", "2026-10-22")).toBe(false);
    expect(isPartialPeriod("2026-Q4", "2026-10-22")).toBe(true);
    expect(isPartialPeriod("2026", "2026-10-22")).toBe(true);
  });
});

describe("savings maths", () => {
  it("computes the savings rate to one decimal", () => {
    expect(savingsRate(397200, 344300)).toBe(13.3);
    expect(savingsRate(100, 0)).toBe(100);
    expect(savingsRate(100, 150)).toBe(-50);
  });

  it("has no rate without income", () => {
    expect(savingsRate(0, 500)).toBeNull();
    expect(savingsRateLabel(0, 500)).toBe("No income");
    expect(savingsRateLabel(397200, 344300)).toBe("13.3%");
    expect(savingsRateLabel(200, 100)).toBe("50%");
  });

  it("formats percents without a trailing .0", () => {
    expect(formatPercent(57)).toBe("57%");
    expect(formatPercent(61.2)).toBe("61.2%");
    expect(formatPercent(0)).toBe("0%");
  });

  it("rounds shares so they add up to 100", () => {
    const shares = sharesOf([1, 1, 1]);
    expect(shares).toEqual([33.4, 33.3, 33.3]);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
    expect(sharesOf([243212, 154000])).toEqual([61.2, 38.8]);
    expect(sharesOf([0, 0])).toEqual([0, 0]);
    expect(sharesOf([5], 10)).toEqual([50]);
  });
});

describe("periodSeries", () => {
  const rows = [
    { month: "2026-01", incomeCents: 1000, spentCents: 400 },
    { month: "2026-03", incomeCents: 500, spentCents: 800 },
    { month: "2026-05", incomeCents: 200, spentCents: 0 },
  ];

  it("fills months with no data with zeros and marks the current one partial", () => {
    const points = periodSeries(rows, "2026-01", "2026-05", "2026-05-10");
    expect(points.map((p) => p.key)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"]);
    expect(points[1]).toMatchObject({ incomeCents: 0, spentCents: 0, savingsCents: 0, savingsRate: null, partial: false });
    expect(points[2]).toMatchObject({ savingsCents: -300, savingsRate: -60 });
    expect(points[4]!.partial).toBe(true);
  });

  it("sums months into quarters and years", () => {
    const quarters = periodSeries(rows, "2026-Q1", "2026-Q2", "2026-05-10");
    expect(quarters.map((p) => [p.key, p.incomeCents, p.spentCents])).toEqual([
      ["2026-Q1", 1500, 1200],
      ["2026-Q2", 200, 0],
    ]);
    const years = periodSeries(rows, "2025", "2026", "2026-05-10");
    expect(years[0]).toMatchObject({ key: "2025", incomeCents: 0, partial: false });
    expect(years[1]).toMatchObject({ key: "2026", incomeCents: 1700, spentCents: 1200, partial: true });
  });

  it("finds where the year changes", () => {
    const points = periodSeries([], "2025-11", "2026-02", "2026-01-15");
    expect(yearBoundaries(points)).toEqual([
      { index: 0, year: 2025 },
      { index: 2, year: 2026 },
    ]);
  });
});

describe("groupFlow", () => {
  const categories: FlowCategory[] = [
    { id: "groc", name: "Groceries", groupId: "food", groupName: "Food" },
    { id: "rest", name: "Restaurants", groupId: "food", groupName: "Food" },
    { id: "gas", name: "Gas", groupId: "auto", groupName: "Auto" },
    { id: "pay", name: "Paychecks", groupId: "inc", groupName: "Income" },
  ];
  const rows: FlowRow[] = [
    { categoryId: "groc", merchant: "Safeway", incomeCents: 0, spentCents: 3000 },
    { categoryId: "groc", merchant: "Trader Joe's", incomeCents: 0, spentCents: 2000 },
    { categoryId: "rest", merchant: "safeway ", incomeCents: 0, spentCents: 1000 },
    { categoryId: "gas", merchant: "Shell", incomeCents: 0, spentCents: 4000 },
    { categoryId: null, merchant: "Cash", incomeCents: 0, spentCents: 500 },
    { categoryId: "pay", merchant: "Acme", incomeCents: 10000, spentCents: 0 },
    { categoryId: "groc", merchant: "Safeway", incomeCents: 250, spentCents: 0 },
  ];

  it("groups expenses by category, biggest first, with shares", () => {
    const items = groupFlow(rows, categories, "category", "expense");
    expect(items.map((i) => [i.name, i.cents])).toEqual([
      ["Gas", 4000],
      ["Groceries", 5000],
      ["Restaurants", 1000],
      ["Uncategorized", 500],
    ].sort((a, b) => (b[1] as number) - (a[1] as number)));
    expect(items.reduce((sum, i) => sum + i.share, 0)).toBeCloseTo(100, 5);
  });

  it("groups by category group, by merchant (ignoring case) and by both", () => {
    expect(groupFlow(rows, categories, "group", "expense").map((i) => [i.name, i.cents])).toEqual([
      ["Food", 6000],
      ["Auto", 4000],
      ["Uncategorized", 500],
    ]);
    const merchants = groupFlow(rows, categories, "merchant", "expense");
    expect(merchants[0]).toMatchObject({ name: "Safeway", cents: 4000 });
    expect(groupFlow(rows, categories, "both", "expense")[0]!.name).toBe("Food: Groceries");
  });

  it("keeps income and expenses apart", () => {
    const income = groupFlow(rows, categories, "category", "income");
    expect(income.map((i) => [i.name, i.cents])).toEqual([
      ["Paychecks", 10000],
      ["Groceries", 250],
    ]);
    expect(sumFlow(rows)).toMatchObject({ incomeCents: 10250, spentCents: 10500, savingsCents: -250 });
  });
});

describe("filter checkboxes", () => {
  it("reports checked, indeterminate and unchecked", () => {
    expect(checkState(["a", "b"], new Set(["a", "b", "c"]))).toBe("checked");
    expect(checkState(["a", "b"], new Set(["a"]))).toBe("indeterminate");
    expect(checkState(["a", "b"], new Set(["c"]))).toBe("unchecked");
    expect(checkState([], new Set(["a"]))).toBe("unchecked");
  });

  it("toggles a group without touching the input", () => {
    const start = new Set(["a"]);
    expect([...toggleIds(["a", "b"], start)].sort()).toEqual(["a", "b"]);
    expect([...start]).toEqual(["a"]);
    expect([...toggleIds(["a", "b"], new Set(["a", "b", "c"]))]).toEqual(["c"]);
  });

  it("sends no filter when everything is selected", () => {
    expect(selectionToFilter(["a", "b"], new Set(["a", "b"]))).toBeUndefined();
    expect(selectionToFilter(["a", "b"], new Set(["b", "gone"]))).toEqual(["b"]);
  });
});

describe("buildSankey", () => {
  const item = (name: string, cents: number): FlowItem => ({ key: name, name, cents, share: 0 });
  const incomeOf = (data: ReturnType<typeof buildSankey>) =>
    data.links.filter((l) => l.target === "center").reduce((sum, l) => sum + l.cents, 0);
  const outOf = (data: ReturnType<typeof buildSankey>) =>
    data.links.filter((l) => l.source === "center").reduce((sum, l) => sum + l.cents, 0);

  it("balances: sources equal the middle, the middle equals expenses plus savings", () => {
    const data = buildSankey([item("Pay", 8000), item("Interest", 200)], [item("Rent", 3000), item("Food", 1000)]);
    expect(incomeOf(data)).toBe(8200);
    expect(outOf(data)).toBe(8200);
    expect(data.nodes.find((n) => n.id === "savings")).toMatchObject({ name: "Net income", cents: 4200 });
    expect(data.nodes.find((n) => n.id === "center")!.cents).toBe(8200);
    expect(data.totalCents).toBe(8200);
  });

  it("shows overspending as a deficit source, not as negative or hidden savings", () => {
    const data = buildSankey([item("Pay", 1000)], [item("Rent", 1500)]);
    expect(data.nodes.find((n) => n.id === "savings")).toBeUndefined();
    expect(data.nodes.find((n) => n.id === "deficit")).toMatchObject({ kind: "deficit", cents: 500 });
    expect(incomeOf(data)).toBe(1500);
    expect(outOf(data)).toBe(1500);
    expect(data.nodes.every((n) => n.cents > 0)).toBe(true);
  });

  it("folds small items into Other and still balances", () => {
    const expenses = Array.from({ length: 15 }, (_, i) => item(`Cat ${i}`, 100 - i));
    const data = buildSankey([item("Pay", 5000)], expenses, 6);
    const right = data.nodes.filter((n) => n.column === 2 && n.kind !== "savings");
    expect(right).toHaveLength(6);
    const other = right.find((n) => n.kind === "other-expense")!;
    expect(other.name).toBe("Other (10)");
    expect(other.cents).toBe(expenses.slice(5).reduce((sum, e) => sum + e.cents, 0));
    expect(outOf(data)).toBe(5000);
  });

  it("keeps each node's item key so it can link to its page, but not for Other, savings or the shortfall", () => {
    const withKey = (name: string, cents: number): FlowItem => ({ key: `k-${name}`, name, cents, share: 0 });
    const data = buildSankey([withKey("Pay", 100)], [withKey("A", 30), withKey("B", 20), withKey("C", 10)], 2);
    const keys = Object.fromEntries(data.nodes.map((n) => [n.name, n.key]));
    expect(keys).toMatchObject({ Pay: "k-Pay", A: "k-A", "Other (2)": undefined, "Net income": undefined });
  });

  it("is empty with no money", () => {
    expect(buildSankey([], [])).toEqual({ nodes: [], links: [], totalCents: 0 });
  });

  it("shows spending with no income entirely as deficit", () => {
    const data = buildSankey([], [item("Rent", 1500)]);
    expect(data.nodes.find((n) => n.id === "deficit")!.cents).toBe(1500);
    expect(incomeOf(data)).toBe(1500);
  });

  it("describes values as text", () => {
    expect(flowAsText("Expenses", [{ name: "Rent", cents: 150000, share: 61.2 }], (c) => `$${c / 100}`)).toBe("Expenses\nRent\t$1500\t61.2%");
  });
});
