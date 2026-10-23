import { describe, expect, it } from "vitest";

import {
  breakdownFrom,
  breakdownSeries,
  dayRange,
  groupedSeries,
  type HistoryAccount,
  netWorthChange,
  netWorthPerformance,
  netWorthRange,
  periodOf,
  seriesKeys,
} from "./net-worth-chart";

describe("netWorthRange", () => {
  const today = "2026-10-22";
  it("starts the day after the date a month, 3 months or a year back, so the change covers exactly that span", () => {
    expect(netWorthRange("1m", today, null)).toEqual({ from: "2026-09-23", to: today, granularity: "day" });
    expect(netWorthRange("3m", today, null)).toEqual({ from: "2026-07-23", to: today, granularity: "day" });
    expect(netWorthRange("6m", today, null)).toEqual({ from: "2026-04-23", to: today, granularity: "month" });
    expect(netWorthRange("1y", today, null)).toEqual({ from: "2025-10-23", to: today, granularity: "month" });
  });
  it("year to date starts on January 1", () => {
    expect(netWorthRange("ytd", today, null)).toEqual({ from: "2026-01-01", to: today, granularity: "month" });
  });
  it("all time starts at the first activity, or today when there is none", () => {
    expect(netWorthRange("all", today, "2021-05-17")).toEqual({ from: "2021-05-17", to: today, granularity: "month" });
    expect(netWorthRange("all", today, null).from).toBe(today);
    expect(netWorthRange("all", today, "2030-01-01").from).toBe(today);
  });
  it("handles a month-end today", () => {
    expect(netWorthRange("1m", "2026-03-31", null).from).toBe("2026-03-01");
  });
});

describe("series keys", () => {
  it("lists days or months, inclusive", () => {
    expect(dayRange("2026-02-27", "2026-03-02")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
    expect(seriesKeys("2026-04-23", "2026-10-22", "month")).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
    expect(seriesKeys("2026-10-22", "2026-10-22", "day")).toEqual(["2026-10-22"]);
  });
});

const account = (group: HistoryAccount["group"], before: number, changes: Record<string, number> = {}): HistoryAccount => ({
  group,
  balanceBeforeCents: before,
  changeByKey: changes,
});

describe("groupedSeries", () => {
  it("carries each account forward and totals by group, assets up and liabilities negative", () => {
    const series = groupedSeries(
      [account("cash", 1_000, { "2026-02": 500 }), account("cash", 200), account("credit_cards", -300, { "2026-03": -100 }), account("real_estate", 9_000)],
      ["2026-01", "2026-02", "2026-03"],
    );
    expect(series.map((p) => p.groups.cash)).toEqual([1_200, 1_700, 1_700]);
    expect(series.map((p) => p.liabilitiesCents)).toEqual([-300, -300, -400]);
    expect(series.map((p) => p.assetsCents)).toEqual([10_200, 10_700, 10_700]);
    expect(series.map((p) => p.netWorthCents)).toEqual([9_900, 10_400, 10_300]);
    expect(series[2]!.groups.loans).toBe(0);
  });
  it("is empty for no keys and flat for no activity", () => {
    expect(groupedSeries([account("cash", 5)], [])).toEqual([]);
    expect(groupedSeries([account("cash", 5)], ["a", "b"]).map((p) => p.netWorthCents)).toEqual([5, 5]);
  });
});

describe("netWorthChange", () => {
  it("is the amount and the percent of the starting value, to one decimal", () => {
    expect(netWorthChange(34_200_000, 39_713_122)).toEqual({ changeCents: 5_513_122, percent: 16.1 });
    expect(netWorthChange(10_000, 9_000)).toEqual({ changeCents: -1_000, percent: -10 });
  });
  it("has no percent from zero, and measures a negative start against its size", () => {
    expect(netWorthChange(0, 500).percent).toBeNull();
    expect(netWorthChange(-10_000, -5_000)).toEqual({ changeCents: 5_000, percent: 50 });
  });
});

describe("netWorthPerformance", () => {
  it("gives the series, the starting and current net worth and the change", () => {
    const result = netWorthPerformance(
      [account("cash", 10_000, { "2026-10-02": 2_000, "2026-10-04": -500 }), account("loans", -4_000)],
      { from: "2026-10-01", to: "2026-10-05", granularity: "day" },
    );
    expect(result.points.map((p) => p.netWorthCents)).toEqual([6_000, 8_000, 8_000, 7_500, 7_500]);
    expect(result.baselineCents).toBe(6_000);
    expect(result.currentCents).toBe(7_500);
    expect(result).toMatchObject({ changeCents: 1_500, percent: 25 });
  });
  it("with no points the current value is the starting value", () => {
    const result = netWorthPerformance([account("cash", 100)], { from: "2026-10-05", to: "2026-10-01", granularity: "day" });
    expect(result).toMatchObject({ points: [], currentCents: 100, changeCents: 0 });
  });
});

describe("periods", () => {
  it("maps a month to itself, its quarter or its year", () => {
    expect(periodOf("2026-02", "monthly")).toBe("2026-02");
    expect(periodOf("2026-03", "quarterly")).toBe("2026-Q1");
    expect(periodOf("2026-04", "quarterly")).toBe("2026-Q2");
    expect(periodOf("2026-12", "quarterly")).toBe("2026-Q4");
    expect(periodOf("2026-12", "yearly")).toBe("2026");
  });

  it("loads from the start of the earliest period shown", () => {
    expect(breakdownFrom("monthly", "2026-10-22")).toBe("2025-11-01");
    expect(breakdownFrom("quarterly", "2026-10-22")).toBe("2025-01-01");
    expect(breakdownFrom("yearly", "2026-10-22")).toBe("2022-01-01");
  });
});

describe("breakdownSeries", () => {
  const monthly = groupedSeries(
    [account("cash", 100, { "2026-01": 10, "2026-02": 10, "2026-03": 10, "2026-04": 10, "2026-05": 10 }), account("loans", -50)],
    ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"],
  );

  it("uses the last month of each quarter and marks the current, unfinished one partial", () => {
    const quarters = breakdownSeries(monthly, "quarterly", "2026-05-20");
    expect(quarters.map((q) => [q.key, q.label, q.groups.cash, q.partial])).toEqual([
      ["2026-Q1", "Q1 2026", 130, false],
      ["2026-Q2", "Q2 2026", 150, true],
    ]);
    expect(quarters[1]!.netWorthCents).toBe(100);
  });

  it("monthly keeps each month; the current month is partial unless today is its last day", () => {
    const months = breakdownSeries(monthly, "monthly", "2026-05-20");
    expect(months).toHaveLength(5);
    expect(months.map((m) => m.partial)).toEqual([false, false, false, false, true]);
    expect(breakdownSeries(monthly, "monthly", "2026-05-31").at(-1)!.partial).toBe(false);
  });

  it("yearly rolls everything into the year and keeps only the most recent periods", () => {
    const years = breakdownSeries(monthly, "yearly", "2026-05-20");
    expect(years).toHaveLength(1);
    expect(years[0]).toMatchObject({ key: "2026", label: "2026", partial: true });
    const many = groupedSeries([account("cash", 1)], ["2020-12", "2021-12", "2022-12", "2023-12", "2024-12", "2025-12", "2026-05"]);
    expect(breakdownSeries(many, "yearly", "2026-05-20").map((p) => p.key)).toEqual(["2022", "2023", "2024", "2025", "2026"]);
  });

  it("drops leading periods with no money at all but keeps at least one", () => {
    const sparse = groupedSeries([account("cash", 0, { "2026-03": 5 })], ["2026-01", "2026-02", "2026-03"]);
    expect(breakdownSeries(sparse, "monthly", "2026-03-31").map((p) => p.key)).toEqual(["2026-03"]);
    const empty = groupedSeries([account("cash", 0)], ["2026-01", "2026-02"]);
    expect(breakdownSeries(empty, "monthly", "2026-02-28")).toHaveLength(2);
  });
});
