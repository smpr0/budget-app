import { describe, expect, it } from "vitest";

import {
  actualSeries,
  budgetWrites,
  buildBudgetPlan,
  buildPlannedGrid,
  defaultFlexBucket,
  flexibleWaterfall,
  historyMonths,
  monthsOfYear,
  plannedSeries,
  rolloverBreakdown,
  roundToStep,
  setupTotals,
  suggestPlan,
  sumByYear,
  usedPercent,
  yearsOfDecade,
  type PlanCategoryInput,
} from "./budget-plan";
import { budgetProgress, type BudgetEntry } from "./budgets";
import { monthRange } from "./reports";

const entry = (month: string, amountCents: number, rollover = false): BudgetEntry => ({ month, amountCents, rollover });

const cat = (
  categoryId: string,
  kind: "income" | "expense",
  bucket: PlanCategoryInput["bucket"],
  entries: BudgetEntry[],
  actualByMonth: Record<string, number>,
  groupId = "g",
): PlanCategoryInput => ({ categoryId, groupId, kind, bucket, entries, actualByMonth });

describe("defaultFlexBucket", () => {
  it("puts recurring bills in Fixed, irregular costs in Non-Monthly and the rest in Flexible", () => {
    expect(defaultFlexBucket("Rent & mortgage")).toBe("fixed");
    expect(defaultFlexBucket("Insurance")).toBe("fixed");
    expect(defaultFlexBucket("Loan Repayment")).toBe("fixed");
    expect(defaultFlexBucket("Travel")).toBe("non_monthly");
    expect(defaultFlexBucket("Gifts & Donations")).toBe("non_monthly");
    expect(defaultFlexBucket("Groceries")).toBe("flexible");
    expect(defaultFlexBucket("Gas")).toBe("flexible");
  });
});

describe("budgetWrites", () => {
  it("writes one row for 'future'", () => {
    expect(budgetWrites([entry("2026-01", 100)], "2026-03", 200, false, "future")).toEqual([{ month: "2026-03", amountCents: 200, rollover: false }]);
  });
  it("restores the earlier amount in the next month for 'this month only'", () => {
    expect(budgetWrites([entry("2026-01", 100, true)], "2026-03", 200, false, "this_month")).toEqual([
      { month: "2026-03", amountCents: 200, rollover: false },
      { month: "2026-04", amountCents: 100, rollover: true },
    ]);
  });
  it("restores to zero when there was no budget before", () => {
    expect(budgetWrites([], "2026-03", 200, false, "this_month")).toEqual([
      { month: "2026-03", amountCents: 200, rollover: false },
      { month: "2026-04", amountCents: 0, rollover: false },
    ]);
  });
  it("keeps a row the next month already has and skips a no-op restore", () => {
    expect(budgetWrites([entry("2026-01", 100), entry("2026-04", 300)], "2026-03", 200, false, "this_month")).toHaveLength(1);
    expect(budgetWrites([entry("2026-01", 100)], "2026-03", 100, false, "this_month")).toHaveLength(1);
  });
  it("uses the row set in this very month as the earlier amount", () => {
    const writes = budgetWrites([entry("2026-03", 100)], "2026-03", 250, false, "this_month");
    expect(writes[1]).toEqual({ month: "2026-04", amountCents: 100, rollover: false });
  });
});

describe("buildBudgetPlan (category budget)", () => {
  const month = "2026-03";
  const categories = [
    cat("paycheck", "income", "flexible", [entry("2026-01", 200_000)], { [month]: 480_000 }, "inc"),
    cat("rent", "expense", "fixed", [entry("2026-01", 100_000)], { [month]: 100_000 }, "housing"),
    cat("food", "expense", "flexible", [entry("2026-02", 30_000, true)], { "2026-02": 20_000, [month]: 35_000 }, "food"),
    cat("fun", "expense", "flexible", [], { [month]: 5_000 }, "food"),
  ];
  const plan = buildBudgetPlan({ month, system: "category", categories, flexEntries: [], uncategorizedSpentCents: 1_000 });

  it("totals planned, actual and left to budget", () => {
    expect(plan.income).toMatchObject({ plannedCents: 200_000, actualCents: 480_000, remainingCents: 0 });
    expect(plan.expenses.plannedCents).toBe(130_000);
    expect(plan.expenses.actualCents).toBe(100_000 + 35_000 + 5_000 + 1_000);
    expect(plan.leftToBudgetCents).toBe(70_000);
  });
  it("carries rollover into the available amount", () => {
    const food = plan.rows.find((r) => r.categoryId === "food")!;
    expect(food).toMatchObject({ plannedCents: 30_000, carryCents: 10_000, availableCents: 40_000, remainingCents: 5_000, rollover: true });
    expect(plan.expenses.remainingCents).toBe(140_000 - 141_000);
  });
  it("counts spending without a budget separately", () => {
    expect(plan.unbudgetedSpentCents).toBe(6_000);
    expect(plan.budgetedCents).toBe(140_000);
    expect(plan.budgetedSpentCents).toBe(135_000);
    expect(plan.rows.find((r) => r.categoryId === "fun")).toMatchObject({ budgeted: false, remainingCents: -5_000 });
  });
  it("totals per group", () => {
    expect(plan.groups.food).toMatchObject({ plannedCents: 30_000, actualCents: 40_000 });
  });
});

describe("buildBudgetPlan (flex budget)", () => {
  const month = "2026-03";
  const categories = [
    cat("paycheck", "income", "flexible", [entry("2026-01", 500_000)], { [month]: 500_000 }, "inc"),
    cat("rent", "expense", "fixed", [entry("2026-01", 150_000)], { [month]: 150_000 }, "housing"),
    cat("trip", "expense", "non_monthly", [entry("2026-01", 20_000)], { [month]: 5_000 }, "fun"),
    // These per-category amounts are ignored: the flexible number covers them.
    cat("food", "expense", "flexible", [entry("2026-01", 99_999)], { [month]: 40_000 }, "food"),
    cat("shop", "expense", "flexible", [], { [month]: 25_000 }, "shopping"),
  ];
  const plan = buildBudgetPlan({ month, system: "flex", categories, flexEntries: [entry("2026-01", 60_000)] });

  it("plans fixed + non-monthly + the flexible number", () => {
    expect(plan.expenses.plannedCents).toBe(150_000 + 20_000 + 60_000);
    expect(plan.leftToBudgetCents).toBe(500_000 - 230_000);
    expect(plan.buckets.fixed).toMatchObject({ plannedCents: 150_000, actualCents: 150_000, remainingCents: 0 });
    expect(plan.buckets.non_monthly).toMatchObject({ plannedCents: 20_000, remainingCents: 15_000 });
    expect(plan.buckets.flexible).toMatchObject({ plannedCents: 60_000, actualCents: 65_000, remainingCents: -5_000 });
    expect(plan.flex).toMatchObject({ budgeted: true, actualCents: 65_000, remainingCents: -5_000 });
  });
  it("totals all spending against the plan", () => {
    expect(plan.expenses.actualCents).toBe(150_000 + 5_000 + 65_000);
    expect(plan.expenses.remainingCents).toBe(230_000 - 220_000);
  });
  it("covers flexible categories by the flexible number for the older summary", () => {
    expect(plan.rows.find((r) => r.categoryId === "food")).toMatchObject({ inFlexible: true, plannedCents: 0, budgeted: true });
    expect(plan.budgetedCents).toBe(150_000 + 20_000 + 60_000);
    expect(plan.budgetedSpentCents).toBe(220_000);
    expect(plan.unbudgetedSpentCents).toBe(0);
  });
  it("treats flexible spending as unbudgeted until a flexible number exists", () => {
    const none = buildBudgetPlan({ month, system: "flex", categories, flexEntries: [] });
    expect(none.flex.budgeted).toBe(false);
    expect(none.unbudgetedSpentCents).toBe(65_000);
  });
  it("rolls the flexible number over", () => {
    const rolled = buildBudgetPlan({
      month,
      system: "flex",
      categories: [cat("food", "expense", "flexible", [], { "2026-02": 30_000, [month]: 10_000 })],
      flexEntries: [entry("2026-01", 50_000, true)],
    });
    expect(rolled.flex).toMatchObject({ carryCents: 70_000, availableCents: 120_000, remainingCents: 110_000, rollover: true });
  });
});

describe("flexibleWaterfall", () => {
  it("subtracts each group in turn", () => {
    expect(flexibleWaterfall(1000, [300, 200, 700])).toEqual([700, 500, -200]);
  });
});

describe("rolloverBreakdown and usedPercent", () => {
  it("lists the lines", () => {
    const progress = budgetProgress([entry("2026-01", 100, true)], { "2026-01": 40 }, "2026-02")!;
    expect(rolloverBreakdown(progress)).toEqual({ rolledOverCents: 60, plannedCents: 100, availableCents: 160, actualCents: 0, remainingCents: 160 });
  });
  it("caps and handles zero budgets", () => {
    expect(usedPercent(50, 100)).toBe(50);
    expect(usedPercent(500, 100)).toBe(100);
    expect(usedPercent(0, 0)).toBe(0);
    expect(usedPercent(10, 0)).toBe(100);
  });
});

describe("suggestions", () => {
  it("rounds to $5", () => {
    expect(roundToStep(1_249)).toBe(1_000);
    expect(roundToStep(1_250)).toBe(1_500);
    expect(roundToStep(-300)).toBe(0);
  });
  it("lists the three full months before", () => {
    expect(historyMonths("2026-02")).toEqual(["2025-11", "2025-12", "2026-01"]);
  });
  it("averages history per category and for the flexible total", () => {
    const history = { "2026-01": 10_100, "2026-02": 10_100, "2026-03": 10_100, "2026-04": 99_999 };
    const out = suggestPlan(
      [
        cat("a", "expense", "flexible", [], history),
        cat("b", "expense", "flexible", [], { "2026-01": 1_200, "2026-02": 0, "2026-03": 0 }),
        cat("rent", "expense", "fixed", [], { "2026-01": 100_000 }),
        cat("pay", "income", "flexible", [], { "2026-03": 300_000 }),
      ],
      "2026-04",
    );
    expect(out.byCategory).toEqual({ a: 10_000, b: 500, rent: 33_500, pay: 100_000 });
    // 10,100 + 400 = 10,500 → $105
    expect(out.flexibleCents).toBe(10_500);
  });
  it("suggests nothing without history", () => {
    expect(suggestPlan([cat("a", "expense", "flexible", [], {})], "2026-04")).toEqual({ byCategory: { a: 0 }, flexibleCents: 0 });
  });
});

describe("setupTotals", () => {
  it("sums income, expenses (plus the flexible number) and what is left", () => {
    expect(setupTotals([200_000], [50_000, 25_000], 100_000)).toEqual({ incomeCents: 200_000, expensesCents: 175_000, leftCents: 25_000 });
    expect(setupTotals([], [100])).toEqual({ incomeCents: 0, expensesCents: 100, leftCents: -100 });
  });
});

describe("buildPlannedGrid", () => {
  const months = monthRange("2026-10", "2027-03");
  const cats = [
    { categoryId: "pay", groupId: "inc", kind: "income" as const, bucket: "flexible" as const, entries: [entry("2026-11", 200_000)] },
    { categoryId: "rent", groupId: "house", kind: "expense" as const, bucket: "fixed" as const, entries: [entry("2026-10", 100_000), entry("2027-01", 110_000)] },
    { categoryId: "food", groupId: "food", kind: "expense" as const, bucket: "flexible" as const, entries: [entry("2026-10", 30_000)] },
    { categoryId: "trip", groupId: "fun", kind: "expense" as const, bucket: "non_monthly" as const, entries: [] },
  ];

  it("plans each month with the 'in effect until a later row' rule (category budget)", () => {
    const grid = buildPlannedGrid("category", cats, [], months, "month");
    expect(grid.columns).toEqual(months);
    expect(grid.categories.pay).toEqual([0, 200_000, 200_000, 200_000, 200_000, 200_000]);
    expect(grid.categories.rent).toEqual([100_000, 100_000, 100_000, 110_000, 110_000, 110_000]);
    expect(grid.groups.food).toEqual(Array(6).fill(30_000));
    expect(grid.incomeTotals[0]).toBe(0);
    expect(grid.expenseTotals).toEqual([130_000, 130_000, 130_000, 140_000, 140_000, 140_000]);
    expect(grid.categories.trip).toEqual(Array(6).fill(0));
  });

  it("adds a year up month by month, so a year with budgets starting part-way is lower", () => {
    const grid = buildPlannedGrid("category", cats, [], months, "year");
    expect(grid.columns).toEqual(["2026", "2027"]);
    expect(grid.categories.pay).toEqual([400_000, 600_000]);
    expect(grid.categories.rent).toEqual([300_000, 330_000]);
    expect(grid.incomeTotals).toEqual([400_000, 600_000]);
  });

  it("plans fixed + non-monthly + the flexible number in a flex budget", () => {
    const grid = buildPlannedGrid("flex", cats, [entry("2026-12", 50_000)], months, "year");
    expect(grid.categories.food).toEqual([0, 0]);
    expect(grid.flex).toEqual([50_000, 150_000]);
    expect(grid.buckets.fixed).toEqual([300_000, 330_000]);
    expect(grid.buckets.flexible).toEqual([50_000, 150_000]);
    expect(grid.expenseTotals).toEqual([350_000, 480_000]);
  });
});

describe("period series", () => {
  it("lists months and years", () => {
    expect(monthsOfYear("2026-10")).toHaveLength(12);
    expect(monthsOfYear("2026-10")[0]).toBe("2026-01");
    expect(yearsOfDecade("2026-10")).toEqual([2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035]);
    expect(monthRange("2025-11", "2026-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
  it("sums planned amounts that stay in effect and actuals by month", () => {
    const months = monthRange("2026-01", "2026-04");
    expect(plannedSeries([[entry("2026-02", 100)], [entry("2026-01", 10), entry("2026-04", 20)]], months)).toEqual([10, 110, 110, 120]);
    expect(actualSeries([{ "2026-01": 5 }, { "2026-01": 1, "2026-03": 2 }], months)).toEqual([6, 0, 2, 0]);
  });
  it("adds months up per year", () => {
    expect(sumByYear(["2025-12", "2026-01", "2026-02"], [1, 2, 3])).toEqual({ "2025": 1, "2026": 5 });
  });
});
