import { describe, expect, it } from "vitest";

import {
  activePriceMicros,
  companyEquityValue,
  type EquityGrant,
  equityValueCents,
  formatMicros,
  grantValue,
  wholeMonthsBetween,
  parsePriceToMicros,
  vestedQuantity,
} from "./equity";

describe("parsePriceToMicros", () => {
  it("reads dollars and fractions of a cent exactly", () => {
    expect(parsePriceToMicros("12.5")).toBe(12_500_000);
    expect(parsePriceToMicros("0.0412")).toBe(41_200);
    expect(parsePriceToMicros("$1,234.000001")).toBe(1_234_000_001);
    expect(parsePriceToMicros("7")).toBe(7_000_000);
    expect(parsePriceToMicros("0.1")).toBe(100_000);
  });

  it("rejects text that is not a price", () => {
    for (const bad of ["", "abc", "-1", "1.2345678", "1e3", "1.2.3", "$", ".5"]) expect(parsePriceToMicros(bad)).toBeNull();
  });
});

describe("formatMicros", () => {
  it("shows at least two decimals and no trailing zeros beyond that", () => {
    expect(formatMicros(12_500_000)).toBe("12.50");
    expect(formatMicros(41_200)).toBe("0.0412");
    expect(formatMicros(7_000_000)).toBe("7.00");
    expect(formatMicros(1_234_000_001)).toBe("1234.000001");
  });

  it("round-trips with parsePriceToMicros", () => {
    for (const micros of [1, 41_200, 999_999, 12_345_678]) expect(parsePriceToMicros(formatMicros(micros))).toBe(micros);
  });
});

describe("equityValueCents", () => {
  it("multiplies shares by price and rounds to the nearest cent", () => {
    expect(equityValueCents(1000, 12_500_000)).toBe(1_250_000);
    expect(equityValueCents(1000, 41_200)).toBe(4_120);
    expect(equityValueCents(1, 5_000)).toBe(1); // half a cent rounds up
    expect(equityValueCents(1, 4_999)).toBe(0);
  });

  it("stays exact for very large share counts", () => {
    expect(equityValueCents(900_000_000, 123_456_789)).toBe(11_111_111_010_000);
  });

  it("is zero for no shares or no price", () => {
    expect(equityValueCents(0, 1_000_000)).toBe(0);
    expect(equityValueCents(100, 0)).toBe(0);
  });
});

describe("activePriceMicros", () => {
  const prices = { fmvPriceMicros: 1, preferredPriceMicros: 2, customPriceMicros: null };
  it("follows the valuation method", () => {
    expect(activePriceMicros({ ...prices, valuationMethod: "fmv_409a" })).toBe(1);
    expect(activePriceMicros({ ...prices, valuationMethod: "preferred" })).toBe(2);
  });
  it("is zero when that price was never entered", () => {
    expect(activePriceMicros({ ...prices, valuationMethod: "custom" })).toBe(0);
  });
});

describe("wholeMonthsBetween", () => {
  it("counts a month once its day is reached", () => {
    expect(wholeMonthsBetween("2024-01-15", "2024-02-14")).toBe(0);
    expect(wholeMonthsBetween("2024-01-15", "2024-02-15")).toBe(1);
    expect(wholeMonthsBetween("2023-01-31", "2024-01-31")).toBe(12);
    expect(wholeMonthsBetween("2024-06-01", "2024-01-01")).toBe(-5);
  });
});

const rsu: EquityGrant = {
  type: "rsu",
  quantity: 4800,
  strikePriceMicros: null,
  grantDate: "2024-01-01",
  cliffMonths: 12,
  vestingMonths: 48,
  vestingFrequency: "monthly",
};

describe("vestedQuantity", () => {
  it("vests nothing before the cliff", () => {
    expect(vestedQuantity(rsu, "2024-12-31")).toBe(0);
  });

  it("vests the elapsed share all at once at the cliff", () => {
    expect(vestedQuantity(rsu, "2025-01-01")).toBe(1200);
  });

  it("vests monthly after the cliff", () => {
    expect(vestedQuantity(rsu, "2026-01-01")).toBe(2400);
    expect(vestedQuantity(rsu, "2026-01-20")).toBe(2400);
  });

  it("only vests on period boundaries for quarterly and annual schedules", () => {
    expect(vestedQuantity({ ...rsu, vestingFrequency: "quarterly" }, "2025-03-31")).toBe(1200);
    expect(vestedQuantity({ ...rsu, vestingFrequency: "quarterly" }, "2025-04-01")).toBe(1500);
    expect(vestedQuantity({ ...rsu, cliffMonths: 0, vestingFrequency: "annually" }, "2025-12-31")).toBe(1200);
  });

  it("is fully vested after the schedule ends", () => {
    expect(vestedQuantity(rsu, "2028-01-01")).toBe(4800);
    expect(vestedQuantity(rsu, "2040-01-01")).toBe(4800);
  });

  it("vests nothing before the grant date", () => {
    expect(vestedQuantity(rsu, "2023-06-01")).toBe(0);
  });

  it("treats plain shares as fully vested", () => {
    expect(vestedQuantity({ ...rsu, type: "shares" }, "2024-01-01")).toBe(4800);
  });
});

describe("grantValue and companyEquityValue", () => {
  const options: EquityGrant = { ...rsu, type: "options", quantity: 1000, strikePriceMicros: 2_000_000, cliffMonths: 0, vestingMonths: 10, vestingFrequency: "monthly" };

  it("values options at the price above their strike", () => {
    // 5 months in: 500 vested, worth (5.00 - 2.00) each
    expect(grantValue(options, 5_000_000, "2024-06-01")).toEqual({ vestedQuantity: 500, vestedCents: 150_000, unvestedCents: 150_000 });
  });

  it("values options below their strike at zero", () => {
    expect(grantValue(options, 1_500_000, "2024-06-01")).toEqual({ vestedQuantity: 500, vestedCents: 0, unvestedCents: 0 });
  });

  it("values RSUs at the full price", () => {
    expect(grantValue(rsu, 10_000_000, "2025-01-01")).toEqual({ vestedQuantity: 1200, vestedCents: 12_000_00, unvestedCents: 36_000_00 });
  });

  it("adds up a company's grants", () => {
    const total = companyEquityValue([rsu, options], 5_000_000, "2025-01-01");
    expect(total.totalCents).toBe(total.vestedCents + total.unvestedCents);
    expect(total.vestedCents).toBe(1200 * 500 + 1000 * 300);
  });

  it("is zero with no grants", () => {
    expect(companyEquityValue([], 5_000_000, "2025-01-01")).toEqual({ vestedCents: 0, unvestedCents: 0, totalCents: 0 });
  });
});
