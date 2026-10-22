import { describe, expect, it } from "vitest";

import { formatDateString, formatMonth, formatMonthRange, formatMonthShort, formatMonthTick } from "./dates";
import { formatCents, formatCentsCompact } from "./money";

// The formatters are plain code (the phone's JavaScript engine lacks some `Intl` options), but they must show exactly
// what `Intl` showed before, so the web app's output does not change. These tests compare them with `Intl`.

const intlCurrency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const intlCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/** Small seeded random generator, so a failure can be reproduced. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Amounts in cents: random across magnitudes, plus the boundaries where rounding and unit changes happen. */
function sampleCents(): number[] {
  const random = seeded(20261021);
  const values = new Set<number>();

  for (let i = 0; i < 40_000; i++) {
    const magnitude = 10 ** Math.floor(random() * 13); // 1 cent up to $10 billion
    values.add(Math.floor(random() * magnitude * 10));
  }

  for (let exponent = 0; exponent <= 13; exponent++) {
    const power = 10 ** exponent;
    for (const delta of [-2, -1, 0, 1, 2]) values.add(Math.max(0, power + delta));
  }

  // Halfway points between displayed tenths of a unit (x.x5), and the 999.95-of-a-unit boundary, for every unit.
  for (const unit of [1, 1e3, 1e6, 1e9]) {
    const step = unit * 10;
    for (let tenths = 0; tenths <= 40; tenths++) {
      for (const delta of [-1, 0, 1]) values.add(Math.max(0, tenths * step + step / 2 + delta));
    }
    for (const delta of [-2, -1, 0, 1, 2]) values.add(unit * 99_995 + delta);
  }

  // Negative zero is left out on purpose: Intl prints it as "-$0.00", which is a quirk, not behavior to copy.
  return [...values].flatMap((cents) => (cents === 0 ? [0] : [cents, -cents]));
}

describe("formatCents matches Intl", () => {
  it("agrees on every sampled amount, positive and negative", () => {
    const mismatches = sampleCents()
      .filter((cents) => formatCents(cents) !== intlCurrency.format(cents / 100))
      .slice(0, 5)
      .map((cents) => `${cents}: got ${formatCents(cents)}, Intl ${intlCurrency.format(cents / 100)}`);
    expect(mismatches).toEqual([]);
  });

  it.each([
    [0, "$0.00"],
    [1, "$0.01"],
    [99, "$0.99"],
    [100_000, "$1,000.00"],
    [123_456_789, "$1,234,567.89"],
    [-99, "-$0.99"],
  ])("formats %i as %s", (cents, expected) => {
    expect(formatCents(cents)).toBe(expected);
  });
});

describe("negative zero", () => {
  it("is shown as zero, without a minus sign (unlike Intl)", () => {
    expect(formatCents(-0)).toBe("$0.00");
    expect(formatCentsCompact(-0)).toBe("$0");
  });
});

describe("formatCentsCompact matches Intl", () => {
  it("agrees on every sampled amount, positive and negative", () => {
    const mismatches = sampleCents()
      .filter((cents) => formatCentsCompact(cents) !== intlCompact.format(cents / 100))
      .slice(0, 8)
      .map((cents) => `${cents}: got ${formatCentsCompact(cents)}, Intl ${intlCompact.format(cents / 100)}`);
    expect(mismatches).toEqual([]);
  });

  it.each([
    [0, "$0"],
    [4, "$0"],
    [1_250, "$12.5"],
    [99_996, "$1K"], // $999.96 rounds up to $1,000, which is $1K
    [99_995_000, "$1M"], // $999,950 rounds up to $1,000K, which is $1M
    [123_456, "$1.2K"],
    [-80_000, "-$800"],
  ])("formats %i as %s", (cents, expected) => {
    expect(formatCentsCompact(cents)).toBe(expected);
  });
});

describe("date and month text matches Intl", () => {
  const intlDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
  const intlMonth = (date: Date, options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

  it("formatDateString agrees for every day from 1990 to 2060", () => {
    const mismatches: string[] = [];
    for (let day = Date.UTC(1990, 0, 1); day <= Date.UTC(2060, 11, 31); day += 86_400_000) {
      const date = new Date(day);
      const iso = date.toISOString().slice(0, 10);
      if (formatDateString(iso) !== intlDate.format(date) && mismatches.length < 5) {
        mismatches.push(`${iso}: got ${formatDateString(iso)}, Intl ${intlDate.format(date)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("month formats agree for every month from 2000 to 2100", () => {
    const mismatches: string[] = [];
    for (let year = 2000; year <= 2100; year++) {
      for (let month = 1; month <= 12; month++) {
        const key = `${year}-${String(month).padStart(2, "0")}`;
        const date = new Date(Date.UTC(year, month - 1, 1));
        const expectations: [string, string, string][] = [
          ["formatMonth", formatMonth(key), intlMonth(date, { month: "long", year: "numeric" })],
          ["formatMonthShort", formatMonthShort(key), intlMonth(date, { month: "short", year: "numeric" })],
          ["formatMonthTick", formatMonthTick(key, 3), intlMonth(date, { month: "short" })],
        ];
        for (const [name, got, expected] of expectations) {
          // January ticks carry the year, so only compare the non-January case directly.
          if (name === "formatMonthTick" && month === 1) continue;
          if (got !== expected && mismatches.length < 5) mismatches.push(`${name}(${key}): got ${got}, Intl ${expected}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("formatMonthTick adds the year for the first label and for January", () => {
    expect(formatMonthTick("2026-10", 0)).toBe("Oct '26");
    expect(formatMonthTick("2026-10", 3)).toBe("Oct");
    expect(formatMonthTick("2026-01", 3)).toBe("Jan '26");
  });

  it("formatMonthRange shows a range or a single month", () => {
    expect(formatMonthRange("2026-05", "2026-10")).toBe("May 2026 – Oct 2026");
    expect(formatMonthRange("2026-03", "2026-03")).toBe("March 2026");
  });

  it("passes through input that isn't a date or month", () => {
    expect(formatDateString("not a date")).toBe("not a date");
    expect(formatMonth("2026-13")).toBe("2026-13");
    expect(formatMonthShort("oops")).toBe("oops");
    expect(formatMonthTick("oops", 0)).toBe("oops");
  });
});
