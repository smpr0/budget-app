import { describe, expect, it } from "vitest";

import {
  addMonths,
  budgetProgress,
  entryInEffect,
  isValidMonthString,
  MAX_ROLLOVER_MONTHS,
  monthOf,
  monthsBetween,
  type BudgetEntry,
} from "./budgets";

const entry = (month: string, amountCents: number, rollover = false): BudgetEntry => ({ month, amountCents, rollover });

describe("month helpers", () => {
  it("validates", () => {
    expect(isValidMonthString("2026-03")).toBe(true);
    expect(isValidMonthString("2026-13")).toBe(false);
    expect(isValidMonthString("2026-00")).toBe(false);
    expect(isValidMonthString("2026-3")).toBe(false);
    expect(isValidMonthString("2026-03-01")).toBe(false);
  });
  it("adds months across year boundaries", () => {
    expect(addMonths("2026-03", 1)).toBe("2026-04");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-01", -13)).toBe("2024-12");
    expect(addMonths("2026-05", 0)).toBe("2026-05");
  });
  it("counts months between", () => {
    expect(monthsBetween("2026-01", "2026-04")).toBe(3);
    expect(monthsBetween("2025-11", "2026-02")).toBe(3);
    expect(monthsBetween("2026-04", "2026-01")).toBe(-3);
  });
  it("takes the month of a date", () => {
    expect(monthOf("2026-03-17")).toBe("2026-03");
  });
});

describe("entryInEffect", () => {
  const entries = [entry("2026-01", 100), entry("2026-04", 200)];
  it("uses the latest entry at or before the month", () => {
    expect(entryInEffect(entries, "2026-03")?.amountCents).toBe(100);
    expect(entryInEffect(entries, "2026-04")?.amountCents).toBe(200);
    expect(entryInEffect(entries, "2027-01")?.amountCents).toBe(200);
  });
  it("is null before the first entry", () => {
    expect(entryInEffect(entries, "2025-12")).toBeNull();
    expect(entryInEffect([], "2026-01")).toBeNull();
  });
});

describe("budgetProgress", () => {
  it("is null when no budget applies yet", () => {
    expect(budgetProgress([entry("2026-05", 100)], {}, "2026-04")).toBeNull();
  });

  it("without rollover, each month stands alone", () => {
    const p = budgetProgress([entry("2026-01", 50_000)], { "2026-01": 10_000, "2026-02": 62_000 }, "2026-02");
    expect(p).toEqual({
      budgetCents: 50_000,
      carryCents: 0,
      spentCents: 62_000,
      availableCents: 50_000,
      remainingCents: -12_000,
      rollover: false,
    });
  });

  it("carries unspent money forward with rollover, across several months", () => {
    const entries = [entry("2026-01", 50_000, true)];
    const spent = { "2026-01": 40_000, "2026-02": 30_000 };
    // Jan leaves 10k; Feb has 50k + 10k, spends 30k, leaves 30k; Mar has 50k + 30k.
    expect(budgetProgress(entries, spent, "2026-02")).toMatchObject({ carryCents: 10_000, availableCents: 60_000, remainingCents: 30_000 });
    expect(budgetProgress(entries, spent, "2026-03")).toMatchObject({ carryCents: 30_000, availableCents: 80_000, spentCents: 0, remainingCents: 80_000 });
  });

  it("carries overspending forward as a negative balance", () => {
    const p = budgetProgress([entry("2026-01", 10_000, true)], { "2026-01": 15_000 }, "2026-02");
    expect(p).toMatchObject({ carryCents: -5_000, availableCents: 5_000 });
  });

  it("treats refunds (negative spending) as extra room", () => {
    const p = budgetProgress([entry("2026-01", 10_000, true)], { "2026-01": -2_000 }, "2026-02");
    expect(p?.carryCents).toBe(12_000);
  });

  it("starts fresh in a month where rollover is off, and resumes when it's turned on", () => {
    const entries = [entry("2026-01", 10_000, true), entry("2026-03", 10_000, false), entry("2026-05", 10_000, true)];
    // Jan leaves 10k -> Feb carries 10k; Feb leaves 20k, but March has rollover off so it carries nothing.
    expect(budgetProgress(entries, {}, "2026-02")?.carryCents).toBe(10_000);
    expect(budgetProgress(entries, {}, "2026-03")?.carryCents).toBe(0);
    // Mar and Apr are off (no carry out). May turns it on but nothing was carried in.
    expect(budgetProgress(entries, {}, "2026-05")?.carryCents).toBe(0);
    expect(budgetProgress(entries, {}, "2026-06")?.carryCents).toBe(10_000);
  });

  it("uses a changed amount from its month on", () => {
    const entries = [entry("2026-01", 10_000, true), entry("2026-02", 20_000, true)];
    expect(budgetProgress(entries, {}, "2026-03")).toMatchObject({ budgetCents: 20_000, carryCents: 30_000, availableCents: 50_000 });
  });

  it("only looks back a bounded number of months", () => {
    const entries = [entry("2000-01", 100, true)];
    const p = budgetProgress(entries, {}, "2026-01")!;
    // Starts counting MAX_ROLLOVER_MONTHS back: that many months of 100 each have accumulated.
    expect(p.carryCents).toBe(100 * MAX_ROLLOVER_MONTHS);
  });

  it("never produces fractional cents", () => {
    const p = budgetProgress([entry("2026-01", 3_333, true)], { "2026-01": 1 }, "2026-02")!;
    expect(Number.isInteger(p.carryCents)).toBe(true);
  });
});
