import { describe, expect, it } from "vitest";

import {
  DASHBOARD_WIDGET_IDS,
  defaultDashboardLayout,
  gettingStartedSteps,
  isCompleteDashboardLayout,
  mergeDashboardLayout,
  moveWidget,
  netWorthDailySeries,
  netWorthRangeStart,
  percentChange,
  recapWeeks,
  setWidgetEnabled,
  spendingTrendSeries,
  splitColumns,
  visibleWidgets,
  weekStart,
} from "./dashboard";

describe("default layout", () => {
  it("lists every widget once, all on except the getting started guide", () => {
    const layout = defaultDashboardLayout();
    expect(layout.map((item) => item.id)).toEqual([...DASHBOARD_WIDGET_IDS]);
    expect(layout.filter((item) => !item.enabled).map((item) => item.id)).toEqual(["getting_started"]);
    expect(isCompleteDashboardLayout(layout)).toBe(true);
  });

  it("has no credit score widget", () => {
    expect(DASHBOARD_WIDGET_IDS as readonly string[]).not.toContain("credit_score");
  });
});

describe("mergeDashboardLayout", () => {
  it("gives the default for anything that isn't a list", () => {
    expect(mergeDashboardLayout(null)).toEqual(defaultDashboardLayout());
    expect(mergeDashboardLayout("nope")).toEqual(defaultDashboardLayout());
    expect(mergeDashboardLayout({})).toEqual(defaultDashboardLayout());
  });

  it("keeps a saved order and settings", () => {
    const saved = [
      { id: "net_worth", enabled: true },
      { id: "transactions", enabled: false },
    ];
    const merged = mergeDashboardLayout(saved);
    expect(merged.slice(0, 2)).toEqual(saved);
    expect(merged).toHaveLength(DASHBOARD_WIDGET_IDS.length);
    expect(isCompleteDashboardLayout(merged)).toBe(true);
  });

  it("appends widgets added since it was saved with their default setting", () => {
    const merged = mergeDashboardLayout([{ id: "budget", enabled: false }]);
    expect(merged[0]).toEqual({ id: "budget", enabled: false });
    expect(merged.find((item) => item.id === "getting_started")).toEqual({ id: "getting_started", enabled: false });
    expect(merged.find((item) => item.id === "goals")).toEqual({ id: "goals", enabled: true });
  });

  it("drops unknown widgets, repeats and malformed entries", () => {
    const merged = mergeDashboardLayout([
      { id: "credit_score", enabled: true },
      { id: "goals", enabled: false },
      { id: "goals", enabled: true },
      { id: "budget" },
      null,
      "budget",
      { id: "recurring", enabled: "yes" },
    ]);
    expect(merged[0]).toEqual({ id: "goals", enabled: false });
    expect(merged.filter((item) => item.id === "goals")).toHaveLength(1);
    expect(isCompleteDashboardLayout(merged)).toBe(true);
    // The malformed budget and recurring entries fall back to their defaults.
    expect(merged.find((item) => item.id === "budget")?.enabled).toBe(true);
  });
});

describe("isCompleteDashboardLayout", () => {
  it("rejects missing, repeated and unknown widgets", () => {
    const layout = defaultDashboardLayout();
    expect(isCompleteDashboardLayout(layout.slice(1))).toBe(false);
    expect(isCompleteDashboardLayout([...layout.slice(1), layout[1]!])).toBe(false);
    expect(isCompleteDashboardLayout([...layout.slice(1), { id: "credit_score" as never, enabled: true }])).toBe(false);
  });
});

describe("editing a layout", () => {
  it("shows only enabled widgets, in order", () => {
    const layout = setWidgetEnabled(moveWidget(defaultDashboardLayout(), 7, 0), "transactions", false);
    expect(visibleWidgets(layout)).toEqual(["net_worth", "weekly_recap", "budget", "investments", "goals", "recurring", "spending_trend"]);
  });

  it("moves a widget up and down without changing the others' settings", () => {
    const layout = defaultDashboardLayout();
    expect(moveWidget(layout, 0, 2).map((item) => item.id).slice(0, 3)).toEqual(["weekly_recap", "budget", "transactions"]);
    expect(moveWidget(layout, 2, 0).map((item) => item.id).slice(0, 3)).toEqual(["budget", "transactions", "weekly_recap"]);
    expect(moveWidget(layout, 3, 99).at(-1)?.id).toBe("investments");
    expect(moveWidget(layout, 99, 0)).toEqual(layout);
    expect(moveWidget(layout, 0, 3)).toHaveLength(layout.length);
  });

  it("does not change the layout it is given", () => {
    const layout = defaultDashboardLayout();
    moveWidget(layout, 0, 3);
    setWidgetEnabled(layout, "budget", false);
    expect(layout).toEqual(defaultDashboardLayout());
  });
});

describe("splitColumns", () => {
  it("puts the first widgets on the left so the stacked columns keep the chosen order", () => {
    const ids = visibleWidgets(defaultDashboardLayout());
    const [left, right] = splitColumns(ids);
    expect([...left, ...right]).toEqual(ids);
    expect(left.length).toBeGreaterThan(0);
    expect(right.length).toBeGreaterThan(0);
    expect(left[0]).toBe("transactions");
  });

  it("handles none, one and two widgets", () => {
    expect(splitColumns([])).toEqual([[], []]);
    expect(splitColumns(["budget"])).toEqual([["budget"], []]);
    expect(splitColumns(["budget", "goals"])).toEqual([["budget"], ["goals"]]);
  });

  it("balances by height: a tall widget doesn't leave the other column empty", () => {
    const [left, right] = splitColumns(["transactions", "budget", "recurring", "goals"]);
    expect(left).toEqual(["transactions", "budget"]);
    expect(right).toEqual(["recurring", "goals"]);
  });
});

describe("weeks", () => {
  it("starts a week on Sunday", () => {
    expect(weekStart("2026-10-22")).toBe("2026-10-18"); // a Thursday
    expect(weekStart("2026-10-18")).toBe("2026-10-18"); // the Sunday itself
    expect(weekStart("2026-10-24")).toBe("2026-10-18"); // the Saturday
  });

  it("finds the last full week and the one before it", () => {
    expect(recapWeeks("2026-10-22")).toEqual({ from: "2026-10-11", to: "2026-10-17", previousFrom: "2026-10-04", previousTo: "2026-10-10" });
    // On a Sunday the week that just ended is the last full one.
    expect(recapWeeks("2026-10-18").to).toBe("2026-10-17");
    expect(recapWeeks("2026-01-02")).toMatchObject({ from: "2025-12-21", to: "2025-12-27" });
  });
});

describe("netWorthDailySeries", () => {
  it("adds up each day's changes, with liabilities negative", () => {
    const points = netWorthDailySeries(
      [
        { isLiability: false, balanceBeforeCents: 100_00, changeByDate: { "2026-03-02": 50_00, "2026-03-03": -20_00 } },
        { isLiability: true, balanceBeforeCents: -40_00, changeByDate: { "2026-03-03": 10_00 } },
      ],
      "2026-03-01",
      "2026-03-03",
    );
    expect(points.map((p) => p.date)).toEqual(["2026-03-01", "2026-03-02", "2026-03-03"]);
    expect(points.map((p) => p.netWorthCents)).toEqual([60_00, 110_00, 100_00]);
    expect(points[2]).toMatchObject({ assetsCents: 130_00, liabilitiesCents: -30_00 });
  });

  it("is empty when the range is backwards and flat with no activity", () => {
    expect(netWorthDailySeries([], "2026-03-02", "2026-03-01")).toEqual([]);
    const flat = netWorthDailySeries([{ isLiability: false, balanceBeforeCents: 5, changeByDate: {} }], "2026-03-01", "2026-03-02");
    expect(flat.map((p) => p.netWorthCents)).toEqual([5, 5]);
  });

  it("ignores changes outside the range", () => {
    const [point] = netWorthDailySeries([{ isLiability: false, balanceBeforeCents: 10, changeByDate: { "2026-02-28": 999 } }], "2026-03-01", "2026-03-01");
    expect(point!.netWorthCents).toBe(10);
  });
});

describe("netWorthRangeStart", () => {
  it("goes back whole months, clamping to the end of a shorter month", () => {
    expect(netWorthRangeStart("1m", "2026-10-22")).toBe("2026-09-22");
    expect(netWorthRangeStart("3m", "2026-10-22")).toBe("2026-07-22");
    expect(netWorthRangeStart("1y", "2026-10-22")).toBe("2025-10-22");
    expect(netWorthRangeStart("1m", "2026-03-31")).toBe("2026-02-28");
    expect(netWorthRangeStart("1m", "2026-01-15")).toBe("2025-12-15");
  });
});

describe("percentChange", () => {
  it("is a percentage of the starting amount, to one decimal", () => {
    expect(percentChange(100_00, 116_00)).toBe(16);
    expect(percentChange(100_00, 95_00)).toBe(-5);
    expect(percentChange(3, 4)).toBe(33.3);
  });

  it("is null with nothing to compare with, and treats a smaller debt as a gain", () => {
    expect(percentChange(0, 500)).toBeNull();
    expect(percentChange(-100_00, -50_00)).toBe(50);
  });
});

describe("spendingTrendSeries", () => {
  const rows = [
    { date: "2026-09-01", spentCents: 10_00 },
    { date: "2026-09-01", spentCents: 5_00 },
    { date: "2026-09-30", spentCents: 20_00 },
    { date: "2026-10-02", spentCents: 7_00 },
    { date: "2026-10-04", spentCents: 3_00 },
    { date: "2026-08-15", spentCents: 999_00 }, // two months back: ignored
  ];

  it("runs the total through each day, stopping this month at today", () => {
    const series = spendingTrendSeries(rows, "2026-10-04");
    expect(series).toHaveLength(31);
    expect(series[0]).toEqual({ day: 1, thisMonthCents: 0, lastMonthCents: 15_00 });
    expect(series[1]).toEqual({ day: 2, thisMonthCents: 7_00, lastMonthCents: 15_00 });
    expect(series[3]).toEqual({ day: 4, thisMonthCents: 10_00, lastMonthCents: 15_00 });
    expect(series[4]).toEqual({ day: 5, thisMonthCents: null, lastMonthCents: 15_00 });
    // September has 30 days, so its line ends there.
    expect(series[29]).toEqual({ day: 30, thisMonthCents: null, lastMonthCents: 35_00 });
    expect(series[30]).toEqual({ day: 31, thisMonthCents: null, lastMonthCents: null });
  });

  it("covers a longer last month, and a short February", () => {
    const march = spendingTrendSeries([{ date: "2026-02-28", spentCents: 1_00 }], "2026-03-31");
    expect(march).toHaveLength(31);
    expect(march[27]).toMatchObject({ day: 28, lastMonthCents: 1_00 });
    expect(march[28]!.lastMonthCents).toBeNull();
    const february = spendingTrendSeries([], "2026-02-10");
    expect(february).toHaveLength(31); // January is longer
    expect(february[27]!.thisMonthCents).toBeNull();
  });

  it("is zero everywhere with no spending", () => {
    const series = spendingTrendSeries([], "2026-10-02");
    expect(series.slice(0, 2).map((p) => p.thisMonthCents)).toEqual([0, 0]);
  });
});

describe("gettingStartedSteps", () => {
  it("marks each step done once there is data for it", () => {
    const none = gettingStartedSteps({ accounts: 0, transactions: 0, budgets: 0, goals: 0, trackedRecurring: 0 });
    expect(none.every((step) => !step.done)).toBe(true);
    expect(none.map((step) => step.href)).toEqual(["/accounts", "/transactions", "/budget", "/recurring", "/goals"]);

    const some = gettingStartedSteps({ accounts: 2, transactions: 9, budgets: 0, goals: 1, trackedRecurring: 0 });
    expect(some.filter((step) => step.done).map((step) => step.id)).toEqual(["account", "transactions", "goal"]);
  });
});
