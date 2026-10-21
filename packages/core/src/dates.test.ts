import { describe, expect, it } from "vitest";

import { formatDateString, isValidDateString, monthBounds, toLocalDateString, toUtcDateString } from "./dates";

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
