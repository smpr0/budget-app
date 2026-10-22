import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonthsToDate,
  daysBetween,
  formatDateString,
  isValidDateString,
  monthBounds,
  toLocalDateString,
  toUtcDateString,
} from "./dates";

describe("addDays", () => {
  it("moves forward and back across months and years", () => {
    expect(addDays("2026-03-30", 5)).toBe("2026-04-04");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("handles leap days", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("is not thrown off by daylight saving changes", () => {
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(addDays("2026-10-31", 2)).toBe("2026-11-02");
  });

  it("rejects invalid dates", () => {
    expect(() => addDays("2026-02-30", 1)).toThrow();
    expect(() => addDays("nope", 1)).toThrow();
  });
});

describe("daysBetween", () => {
  it("counts whole days, signed", () => {
    expect(daysBetween("2026-03-01", "2026-03-04")).toBe(3);
    expect(daysBetween("2026-03-04", "2026-03-01")).toBe(-3);
    expect(daysBetween("2026-03-01", "2026-03-01")).toBe(0);
    expect(daysBetween("2025-01-01", "2026-01-01")).toBe(365);
  });

  it("is exact across daylight saving changes", () => {
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31);
    expect(daysBetween("2026-10-01", "2026-11-01")).toBe(31);
  });
});

describe("addMonthsToDate", () => {
  it("keeps the day of the month", () => {
    expect(addMonthsToDate("2026-03-03", 1)).toBe("2026-04-03");
    expect(addMonthsToDate("2026-11-15", 3)).toBe("2027-02-15");
    expect(addMonthsToDate("2026-03-03", -3)).toBe("2025-12-03");
  });

  it("clamps to the last day of a shorter month", () => {
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsToDate("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsToDate("2026-08-31", 1)).toBe("2026-09-30");
  });

  it("adds years as 12 months", () => {
    expect(addMonthsToDate("2028-02-29", 12)).toBe("2029-02-28");
  });
});

describe("isValidDateString", () => {
  it.each(["2026-01-31", "2024-02-29", "2026-12-01"])("accepts %s", (value) => {
    expect(isValidDateString(value)).toBe(true);
  });

  it.each(["2026-02-30", "2025-02-29", "2026-13-01", "2026-1-5", "20260105", "", "abc"])(
    "rejects %s",
    (value) => {
      expect(isValidDateString(value)).toBe(false);
    },
  );
});

describe("monthBounds", () => {
  it("returns the month start and the next month start", () => {
    expect(monthBounds("2026-03-17")).toEqual({ start: "2026-03-01", end: "2026-04-01" });
  });

  it("rolls over the year in December", () => {
    expect(monthBounds("2026-12-31")).toEqual({ start: "2026-12-01", end: "2027-01-01" });
  });

  it("throws on invalid input", () => {
    expect(() => monthBounds("nope")).toThrow();
  });
});

describe("date string conversion", () => {
  it("formats local dates with zero padding", () => {
    expect(toLocalDateString(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("formats UTC dates", () => {
    expect(toUtcDateString(new Date(Date.UTC(2026, 9, 21, 23, 59)))).toBe("2026-10-21");
  });

  it("formats for display without time zone shifts", () => {
    expect(formatDateString("2026-03-07")).toBe("Mar 7, 2026");
  });
});
