import { describe, expect, it } from "vitest";

import { accountInput, transactionInput, transactionListInput } from "./index";

const validTransaction = {
  accountId: "acc_1",
  categoryId: null,
  date: "2026-03-07",
  amountCents: -1250,
  merchant: "  Blue Bottle  ",
  notes: "",
};

describe("transactionInput", () => {
  it("accepts a valid transaction and normalizes text", () => {
    const parsed = transactionInput.parse(validTransaction);
    expect(parsed.merchant).toBe("Blue Bottle");
    expect(parsed.notes).toBeNull();
  });

  it("rejects a zero amount", () => {
    expect(transactionInput.safeParse({ ...validTransaction, amountCents: 0 }).success).toBe(false);
  });

  it("rejects fractional cents", () => {
    expect(transactionInput.safeParse({ ...validTransaction, amountCents: 12.5 }).success).toBe(false);
  });

  it("rejects impossible dates", () => {
    expect(transactionInput.safeParse({ ...validTransaction, date: "2026-02-30" }).success).toBe(false);
  });

  it("rejects a blank merchant", () => {
    expect(transactionInput.safeParse({ ...validTransaction, merchant: "   " }).success).toBe(false);
  });
});

describe("accountInput", () => {
  it("accepts a valid account", () => {
    const parsed = accountInput.parse({ name: "Chase", type: "checking", openingBalanceCents: 0 });
    expect(parsed.institution).toBeNull();
  });

  it("rejects unknown account types", () => {
    expect(accountInput.safeParse({ name: "X", type: "crypto", openingBalanceCents: 0 }).success).toBe(false);
  });
});

describe("transactionListInput", () => {
  it("applies defaults", () => {
    expect(transactionListInput.parse({})).toEqual({ limit: 30, cursor: 0 });
  });

  it("caps the page size", () => {
    expect(transactionListInput.safeParse({ limit: 1000 }).success).toBe(false);
  });
});
