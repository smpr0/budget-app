import { describe, expect, it } from "vitest";

import { cashFlowSeries, MAX_REPORT_MONTHS, monthRange, netWorthSeries, rankSpending } from "./reports";

describe("monthRange", () => {
  it("is inclusive and crosses year boundaries", () => {
    expect(monthRange("2025-11", "2026-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(monthRange("2026-03", "2026-03")).toEqual(["2026-03"]);
  });
  it("is empty when reversed", () => {
    expect(monthRange("2026-03", "2026-01")).toEqual([]);
  });
  it("can cover the maximum span", () => {
    expect(monthRange("2021-11", "2026-10")).toHaveLength(MAX_REPORT_MONTHS);
  });
});

describe("netWorthSeries", () => {
  const months = ["2026-01", "2026-02", "2026-03"];

  it("accumulates each account's balance and splits assets from liabilities", () => {
    const series = netWorthSeries(
      [
        { isLiability: false, balanceBeforeCents: 100_000, changeByMonth: { "2026-01": 20_000, "2026-03": -5_000 } },
        { isLiability: true, balanceBeforeCents: -50_000, changeByMonth: { "2026-02": 10_000 } },
      ],
      months,
    );
    expect(series).toEqual([
      { month: "2026-01", assetsCents: 120_000, liabilitiesCents: -50_000, netWorthCents: 70_000 },
      { month: "2026-02", assetsCents: 120_000, liabilitiesCents: -40_000, netWorthCents: 80_000 },
      { month: "2026-03", assetsCents: 115_000, liabilitiesCents: -40_000, netWorthCents: 75_000 },
    ]);
  });

  it("keeps an inactive account flat and handles no accounts", () => {
    expect(netWorthSeries([{ isLiability: false, balanceBeforeCents: 500, changeByMonth: {} }], months).map((p) => p.netWorthCents)).toEqual([500, 500, 500]);
    expect(netWorthSeries([], months).map((p) => p.netWorthCents)).toEqual([0, 0, 0]);
  });

  it("does not mutate its input", () => {
    const account = { isLiability: false, balanceBeforeCents: 100, changeByMonth: { "2026-01": 50 } };
    netWorthSeries([account], months);
    expect(account.balanceBeforeCents).toBe(100);
  });
});

describe("cashFlowSeries", () => {
  it("fills missing months with zero and computes the net", () => {
    const series = cashFlowSeries(
      [
        { month: "2026-01", incomeCents: 300_000, spentCents: 120_000 },
        { month: "2026-03", incomeCents: 0, spentCents: 5_000 },
      ],
      ["2026-01", "2026-02", "2026-03"],
    );
    expect(series).toEqual([
      { month: "2026-01", incomeCents: 300_000, spentCents: 120_000, netCents: 180_000 },
      { month: "2026-02", incomeCents: 0, spentCents: 0, netCents: 0 },
      { month: "2026-03", incomeCents: 0, spentCents: 5_000, netCents: -5_000 },
    ]);
  });

  it("combines several rows for the same month and ignores months outside the range", () => {
    const series = cashFlowSeries(
      [
        { month: "2026-01", incomeCents: 100, spentCents: 10 },
        { month: "2026-01", incomeCents: 50, spentCents: 5 },
        { month: "2025-12", incomeCents: 999, spentCents: 999 },
      ],
      ["2026-01"],
    );
    expect(series).toEqual([{ month: "2026-01", incomeCents: 150, spentCents: 15, netCents: 135 }]);
  });
});

describe("rankSpending", () => {
  it("ranks net spending, biggest first, and totals it", () => {
    const { items, totalSpentCents } = rankSpending([
      { categoryId: "a", totalCents: -2_000 },
      { categoryId: "b", totalCents: -9_000 },
      { categoryId: null, totalCents: -500 },
    ]);
    expect(items).toEqual([
      { categoryId: "b", spentCents: 9_000 },
      { categoryId: "a", spentCents: 2_000 },
      { categoryId: null, spentCents: 500 },
    ]);
    expect(totalSpentCents).toBe(11_500);
  });

  it("drops categories with no net spending (income, refunds that outweigh purchases, zero)", () => {
    const { items } = rankSpending([
      { categoryId: "income", totalCents: 300_000 },
      { categoryId: "refunded", totalCents: 1_000 },
      { categoryId: "zero", totalCents: 0 },
      { categoryId: "spent", totalCents: -100 },
    ]);
    expect(items.map((i) => i.categoryId)).toEqual(["spent"]);
  });

  it("can exclude categories and breaks ties by id", () => {
    const { items } = rankSpending(
      [
        { categoryId: "z", totalCents: -100 },
        { categoryId: "a", totalCents: -100 },
        { categoryId: "skip", totalCents: -5_000 },
      ],
      new Set(["skip"]),
    );
    expect(items.map((i) => i.categoryId)).toEqual(["a", "z"]);
  });
});
