import { describe, expect, it } from "vitest";

import { formatCents, formatCentsCompact, formatCentsForInput, parseAmountToCents, sumCents } from "./money";

describe("formatCentsCompact", () => {
  it.each([
    [0, "$0"],
    [50_000, "$500"],
    [123_456, "$1.2K"],
    [250_000_00, "$250K"],
    [3_500_000_00, "$3.5M"],
    [-80_000, "-$800"],
  ])("formats %i as %s", (cents, expected) => {
    expect(formatCentsCompact(cents)).toBe(expected);
  });
});

describe("formatCentsForInput", () => {
  it.each([
    [0, "0.00"],
    [5, "0.05"],
    [123456, "1234.56"],
    [-99, "-0.99"],
  ])("formats %i as %s", (cents, expected) => {
    expect(formatCentsForInput(cents)).toBe(expected);
  });

  it("round-trips through parseAmountToCents", () => {
    for (const cents of [0, 1, 99, 100, 123456, -250, -1]) {
      expect(parseAmountToCents(formatCentsForInput(cents))).toBe(cents);
    }
  });
});

describe("parseAmountToCents", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.34", 1234],
    ["$1,234.56", 123456],
    ["-0.99", -99],
    ["(12.50)", -1250],
    [".5", 50],
    ["0.1", 10],
  ])("parses %s", (input, expected) => {
    expect(parseAmountToCents(input)).toBe(expected);
  });

  it.each(["", ".", "abc", "1.234", "1.2.3", "--5"])(
    "rejects %s",
    (input) => {
      expect(parseAmountToCents(input)).toBeNull();
    },
  );
});

describe("sumCents", () => {
  it("adds without float drift", () => {
    expect(sumCents([10, 20])).toBe(30); // 0.10 + 0.20 is exactly 0.30
  });
});

describe("formatCents", () => {
  it("formats as currency", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(-99)).toBe("-$0.99");
  });
});
