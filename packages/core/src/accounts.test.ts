import { describe, expect, it } from "vitest";

import {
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
