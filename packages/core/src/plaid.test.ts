import { describe, expect, it } from "vitest";

import {
  mapPlaidAccountType,
  openingBalanceFor,
  PLAID_ITEM_STATUSES,
  plaidAmountToCents,
  plaidBalanceToStored,
  plaidMerchant,
} from "./plaid";

describe("plaidAmountToCents", () => {
  it("flips the sign: Plaid's positive is money out", () => {
    expect(plaidAmountToCents(12.34)).toBe(-1234);
    expect(plaidAmountToCents(-2500)).toBe(250000);
  });

  it("is exact where plain multiplication drifts", () => {
    expect(4.35 * 100).not.toBe(435);
    expect(plaidAmountToCents(12.34)).toBe(-1234);
    expect(plaidAmountToCents(0.29)).toBe(-29);
    expect(plaidAmountToCents(1.1)).toBe(-110);
    expect(plaidAmountToCents(4.35)).toBe(-435);
  });

  it("accepts decimal text", () => {
    expect(plaidAmountToCents("89.40")).toBe(-8940);
  });

  it("never returns negative zero", () => {
    expect(Object.is(plaidAmountToCents(0), 0)).toBe(true);
    expect(Object.is(plaidAmountToCents(-0), 0)).toBe(true);
  });

  it("handles large amounts", () => {
    expect(plaidAmountToCents(1234567.89)).toBe(-123456789);
  });

  it("rejects values that aren't numbers", () => {
    expect(() => plaidAmountToCents(Number.NaN)).toThrow();
    expect(() => plaidAmountToCents("abc")).toThrow();
    expect(() => plaidAmountToCents(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe("plaidBalanceToStored", () => {
  it("keeps an asset balance as it is", () => {
    expect(plaidBalanceToStored("checking", 1250.5)).toBe(125050);
    expect(plaidBalanceToStored("savings", 0)).toBe(0);
  });

  it("stores the amount owed on a card or loan as negative", () => {
    expect(plaidBalanceToStored("credit_card", 300)).toBe(-30000);
    expect(plaidBalanceToStored("loan", 10000.25)).toBe(-1000025);
  });

  it("stores a credit in the person's favour as positive", () => {
    expect(plaidBalanceToStored("credit_card", -25)).toBe(2500);
  });

  it("never returns negative zero", () => {
    expect(Object.is(plaidBalanceToStored("credit_card", 0), 0)).toBe(true);
  });
});

describe("mapPlaidAccountType", () => {
  it("maps depository accounts by subtype", () => {
    expect(mapPlaidAccountType("depository", "checking")).toBe("checking");
    expect(mapPlaidAccountType("depository", "savings")).toBe("savings");
    expect(mapPlaidAccountType("depository", "money market")).toBe("savings");
    expect(mapPlaidAccountType("depository", "cash management")).toBe("checking");
    expect(mapPlaidAccountType("depository", null)).toBe("checking");
  });

  it("maps credit, loan and investment", () => {
    expect(mapPlaidAccountType("credit", "credit card")).toBe("credit_card");
    expect(mapPlaidAccountType("loan", "mortgage")).toBe("mortgage");
    expect(mapPlaidAccountType("loan", "student")).toBe("loan");
    expect(mapPlaidAccountType("investment", "401k")).toBe("investment");
    expect(mapPlaidAccountType("brokerage", null)).toBe("investment");
  });

  it("is case-insensitive and falls back to other", () => {
    expect(mapPlaidAccountType("DEPOSITORY", "SAVINGS")).toBe("savings");
    expect(mapPlaidAccountType("other", null)).toBe("other");
    expect(mapPlaidAccountType(undefined, undefined)).toBe("other");
  });
});

describe("openingBalanceFor", () => {
  it("makes opening plus transactions equal the bank's balance", () => {
    const opening = openingBalanceFor(100000, -2500 + 40000);
    expect(opening + (-2500 + 40000)).toBe(100000);
  });

  it("works for liabilities", () => {
    const sum = -5000;
    expect(openingBalanceFor(-30000, sum) + sum).toBe(-30000);
  });

  it("is the balance itself when there are no transactions", () => {
    expect(openingBalanceFor(4200, 0)).toBe(4200);
  });
});

describe("plaidMerchant", () => {
  it("prefers the merchant name", () => {
    expect(plaidMerchant("Starbucks", "STARBUCKS #1234 SEATTLE")).toBe("Starbucks");
  });

  it("falls back to the description, then to Unknown", () => {
    expect(plaidMerchant(null, "ACH DEPOSIT PAYROLL")).toBe("ACH DEPOSIT PAYROLL");
    expect(plaidMerchant("  ", " Transfer ")).toBe("Transfer");
    expect(plaidMerchant(null, "")).toBe("Unknown");
  });

  it("fits the 120 character limit", () => {
    expect(plaidMerchant(null, "x".repeat(300))).toHaveLength(120);
  });
});

describe("PLAID_ITEM_STATUSES", () => {
  it("lists the connection states", () => {
    expect(PLAID_ITEM_STATUSES).toEqual(["ok", "login_required", "error"]);
  });
});
