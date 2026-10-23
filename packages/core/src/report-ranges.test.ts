import { describe, expect, it } from "vitest";

import { DEFAULT_RANGE, isValidCustomRange, MAX_RANGE_DAYS, rangeLabel, RELATIVE_RANGES, resolveRange, resolvedRangeLabel } from "./report-ranges";

const today = "2026-10-23";
const preset = (id: (typeof RELATIVE_RANGES)[number]["id"]) => resolveRange({ kind: "preset", preset: id }, today);

describe("relative ranges", () => {
  it("counts the last N days back from today, inclusive", () => {
    expect(preset("last-7-days")).toEqual({ from: "2026-10-17", to: "2026-10-23" });
    expect(preset("last-14-days")).toEqual({ from: "2026-10-10", to: "2026-10-23" });
    expect(preset("last-30-days")).toEqual({ from: "2026-09-24", to: "2026-10-23" });
  });

  it("covers whole calendar months and years", () => {
    expect(preset("this-month")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(preset("last-month")).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(preset("this-year")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(preset("last-year")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });

  it("handles January, leap February and month ends", () => {
    expect(resolveRange({ kind: "preset", preset: "last-month" }, "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(resolveRange({ kind: "preset", preset: "last-month" }, "2024-03-31")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(resolveRange({ kind: "preset", preset: "last-month" }, "2026-03-31")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });

  it("stays relative: the same preset moves with today", () => {
    expect(resolveRange({ kind: "preset", preset: "last-month" }, "2026-11-02")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
  });

  it("passes a custom range through and labels both kinds", () => {
    expect(resolveRange({ kind: "custom", from: "2026-02-03", to: "2026-04-05" }, today)).toEqual({ from: "2026-02-03", to: "2026-04-05" });
    expect(rangeLabel({ kind: "preset", preset: "last-month" })).toBe("Last month");
    expect(rangeLabel({ kind: "custom", from: "2026-02-03", to: "2026-04-05" })).toBe("Feb 3, 2026 - Apr 5, 2026");
    expect(resolvedRangeLabel(DEFAULT_RANGE, today)).toBe("Oct 1, 2026 - Oct 31, 2026");
  });
});

describe("custom range validation", () => {
  it("needs real dates in order", () => {
    expect(isValidCustomRange("2026-01-01", "2026-01-01")).toBe(true);
    expect(isValidCustomRange("2026-02-01", "2026-01-01")).toBe(false);
    expect(isValidCustomRange("2026-02-30", "2026-03-01")).toBe(false);
    expect(isValidCustomRange("", "2026-03-01")).toBe(false);
  });

  it("caps the length", () => {
    expect(isValidCustomRange("2021-01-01", "2025-12-31")).toBe(true);
    expect(isValidCustomRange("2000-01-01", "2026-01-01")).toBe(false);
    expect(MAX_RANGE_DAYS).toBeGreaterThan(1800);
  });
});
