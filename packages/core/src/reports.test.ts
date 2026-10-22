import { describe, expect, it } from "vitest";

import {
  barPercent,
  cashFlowSeries,
  foldSpending,
  labelledMonths,
  MAX_REPORT_MONTHS,
  monthRange,
  netWorthSeries,
  presetRange,
  rankSpending,
  REPORT_PRESETS,
} from "./reports";

describe("barPercent", () => {
  it("scales a value against the maximum", () => {
    expect(barPercent(50, 200)).toBe(25);
    expect(barPercent(200, 200)).toBe(100);
  });

  it("caps values above the maximum", () => {
    expect(barPercent(500, 200)).toBe(100);
  });

  it("gives 0 for zero, negative or unusable input", () => {
    expect(barPercent(0, 200)).toBe(0);
    expect(barPercent(-5, 200)).toBe(0);
    expect(barPercent(50, 0)).toBe(0);
    expect(barPercent(50, -1)).toBe(0);
    expect(barPercent(Number.NaN, 200)).toBe(0);
  });

  it("keeps a tiny non-zero value visible", () => {
    expect(barPercent(1, 1_000_000)).toBe(2);
  });
});

describe("presetRange", () => {
  it("ends at the current month and covers the stated number of months", () => {
    expect(presetRange("3m", "2026-10")).toEqual({ from: "2026-08", to: "2026-10" });
    expect(presetRange("6m", "2026-10")).toEqual({ from: "2026-05", to: "2026-10" });
    expect(presetRange("12m", "2026-10")).toEqual({ from: "2025-11", to: "2026-10" });
    expect(presetRange("24m", "2026-10")).toEqual({ from: "2024-11", to: "2026-10" });
  });
  it("crosses year boundaries", () => {
    expect(presetRange("6m", "2026-02")).toEqual({ from: "2025-09", to: "2026-02" });
  });
  it("starts year to date in January, including in January itself", () => {
    expect(presetRange("ytd", "2026-10")).toEqual({ from: "2026-01", to: "2026-10" });
    expect(presetRange("ytd", "2026-01")).toEqual({ from: "2026-01", to: "2026-01" });
  });
  it("never exceeds the maximum report length", () => {
    for (const { id } of REPORT_PRESETS) {
      const { from, to } = presetRange(id, "2026-12");
      expect(monthRange(from, to).length).toBeLessThanOrEqual(MAX_REPORT_MONTHS);
    }
  });
});

describe("labelledMonths", () => {
  const year = monthRange("2025-11", "2026-10");

  it("labels every month when they all fit", () => {
    expect(labelledMonths(year, 12)).toEqual(year);
    expect(labelledMonths(year, 20)).toEqual(year);
  });
  it("labels every other month, counted back from the latest", () => {
    expect(labelledMonths(year, 6)).toEqual(["2025-12", "2026-02", "2026-04", "2026-06", "2026-08", "2026-10"]);
  });
  it("always includes the latest month and keeps even spacing", () => {
    for (const max of [2, 3, 4, 5, 7, 11]) {
      const shown = labelledMonths(year, max);
      expect(shown.at(-1)).toBe("2026-10");
      expect(shown.length).toBeLessThanOrEqual(max);
      const gaps = shown.slice(1).map((m, i) => year.indexOf(m) - year.indexOf(shown[i]!));
      expect(new Set(gaps).size).toBeLessThanOrEqual(1);
    }
  });
  it("handles a single month, an empty list and a nonsensical maximum", () => {
    expect(labelledMonths(["2026-03"], 6)).toEqual(["2026-03"]);
    expect(labelledMonths([], 6)).toEqual([]);
    expect(labelledMonths(year, 0)).toEqual(["2026-10"]);
  });
});

describe("foldSpending", () => {
  const items = [5, 4, 3, 2, 1].map((n) => ({ id: `c${n}`, spentCents: n * 1000 }));

  it("leaves a short list alone", () => {
    expect(foldSpending(items, 5)).toEqual({ shown: items, other: null });
    expect(foldSpending(items, 8).other).toBeNull();
  });
  it("keeps the biggest categories and folds the rest into Other", () => {
    const { shown, other } = foldSpending(items, 3);
    expect(shown.map((i) => i.id)).toEqual(["c5", "c4"]);
    expect(other).toEqual({ spentCents: 6000, count: 3 });
  });
  it("preserves the total", () => {
    const { shown, other } = foldSpending(items, 4);
    const total = shown.reduce((s, i) => s + i.spentCents, 0) + (other?.spentCents ?? 0);
    expect(total).toBe(15_000);
  });
  it("handles an empty list", () => {
    expect(foldSpending([], 5)).toEqual({ shown: [], other: null });
  });
});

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
