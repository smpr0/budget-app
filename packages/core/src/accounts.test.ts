import { describe, expect, it } from "vitest";

import {
  ACCOUNT_GROUPS,
  ACCOUNT_TYPES,
  isLiability,
  startingBalanceToEntered,
  startingBalanceToStored,
  summarizeNetWorth,
} from "./accounts";

describe("isLiability", () => {
  it("treats credit cards and loans as liabilities", () => {
    expect(isLiability("credit_card")).toBe(true);
    expect(isLiability("loan")).toBe(true);
    expect(isLiability("checking")).toBe(false);
    expect(isLiability("investment")).toBe(false);
  });

  it("treats mortgages and other liabilities as liabilities, vehicles and valuables as assets", () => {
    expect(isLiability("mortgage")).toBe(true);
    expect(isLiability("other_liability")).toBe(true);
    expect(isLiability("vehicle")).toBe(false);
    expect(isLiability("valuables")).toBe(false);
  });
});

describe("account groups", () => {
  it("puts every account type in exactly one group, on the side that matches isLiability", () => {
    for (const type of ACCOUNT_TYPES) {
      const groups = ACCOUNT_GROUPS.filter((group) => group.types.includes(type));
      expect(groups).toHaveLength(1);
      expect(groups[0]!.side === "liability").toBe(isLiability(type));
    }
  });
});

describe("summarizeNetWorth", () => {
  it("is zero with no accounts", () => {
    expect(summarizeNetWorth([])).toEqual({ assetsCents: 0, liabilitiesCents: 0, netWorthCents: 0 });
  });

  it("subtracts liabilities from assets", () => {
    const result = summarizeNetWorth([
      { type: "checking", balanceCents: 250_000 },
      { type: "investment", balanceCents: 1_000_000 },
      { type: "credit_card", balanceCents: -40_050 },
      { type: "loan", balanceCents: -900_000 },
    ]);
    expect(result).toEqual({
      assetsCents: 1_250_000,
      liabilitiesCents: -940_050,
      netWorthCents: 309_950,
    });
  });

  it("counts a vehicle as an asset and a mortgage as a liability", () => {
    const result = summarizeNetWorth([
      { type: "vehicle", balanceCents: 2_000_000 },
      { type: "mortgage", balanceCents: -30_000_000 },
    ]);
    expect(result).toEqual({ assetsCents: 2_000_000, liabilitiesCents: -30_000_000, netWorthCents: -28_000_000 });
  });

  it("keeps an overdrawn asset account in assets", () => {
    const result = summarizeNetWorth([{ type: "checking", balanceCents: -5_000 }]);
    expect(result.assetsCents).toBe(-5_000);
    expect(result.liabilitiesCents).toBe(0);
  });
});

describe("starting balance conversion", () => {
  it("stores amount owed on liabilities as negative", () => {
    expect(startingBalanceToStored("credit_card", 12_000)).toBe(-12_000);
    expect(startingBalanceToStored("loan", -12_000)).toBe(-12_000);
  });

  it("leaves asset balances unchanged", () => {
    expect(startingBalanceToStored("checking", 12_000)).toBe(12_000);
    expect(startingBalanceToStored("savings", -300)).toBe(-300);
  });

  it("round-trips for the edit form", () => {
    expect(startingBalanceToEntered("credit_card", -12_000)).toBe(12_000);
    expect(startingBalanceToEntered("checking", 12_000)).toBe(12_000);
  });
});
