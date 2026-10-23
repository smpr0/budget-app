import { describe, expect, it } from "vitest";

import {
  accountInput,
  MIN_PASSWORD_LENGTH,
  normalizeRecoveryCode,
  normalizeTotpCode,
  reportRangeInput,
  transactionInput,
  transactionListInput,
} from "./index";

describe("normalizeTotpCode", () => {
  it("accepts six digits, with or without spaces and dashes", () => {
    expect(normalizeTotpCode("123456")).toBe("123456");
    expect(normalizeTotpCode(" 123 456 ")).toBe("123456");
    expect(normalizeTotpCode("123-456")).toBe("123456");
  });

  it("rejects anything else", () => {
    for (const bad of ["", "12345", "1234567", "12345a", "abcdef", "12 34", "１２３４５６"]) expect(normalizeTotpCode(bad)).toBeNull();
  });
});

describe("normalizeRecoveryCode", () => {
  it("trims a recovery code and keeps its case", () => {
    expect(normalizeRecoveryCode("  abCde-fgHij \n")).toBe("abCde-fgHij");
  });

  it("rejects text that is too short or has spaces inside", () => {
    expect(normalizeRecoveryCode("")).toBeNull();
    expect(normalizeRecoveryCode("abc")).toBeNull();
    expect(normalizeRecoveryCode("abcde fghij")).toBeNull();
  });
});

describe("MIN_PASSWORD_LENGTH", () => {
  it("is at least 10 characters", () => {
    expect(MIN_PASSWORD_LENGTH).toBeGreaterThanOrEqual(10);
  });
});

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
    expect(transactionListInput.parse({})).toEqual({ limit: 30, cursor: 0, sort: "date_desc" });
  });

  it("accepts lists, flags and a sort, and rejects bad ones", () => {
    const parsed = transactionListInput.parse({ accountIds: ["a"], categoryIds: ["none", "c"], merchants: [" Shell "], hasNotes: true, isTransfer: false, sort: "amount_desc" });
    expect(parsed).toMatchObject({ accountIds: ["a"], categoryIds: ["none", "c"], merchants: ["Shell"], hasNotes: true, isTransfer: false, sort: "amount_desc" });
    expect(transactionListInput.safeParse({ sort: "random" }).success).toBe(false);
    expect(transactionListInput.safeParse({ merchants: [""] }).success).toBe(false);
    expect(transactionListInput.safeParse({ accountIds: Array.from({ length: 201 }, (_, i) => `a${i}`) }).success).toBe(false);
    expect(transactionListInput.safeParse({ hasNotes: "yes" }).success).toBe(false);
  });

  it("caps the page size", () => {
    expect(transactionListInput.safeParse({ limit: 1000 }).success).toBe(false);
  });

  it("accepts filters and rejects inverted ranges", () => {
    expect(
      transactionListInput.safeParse({ search: " coffee ", dateFrom: "2026-01-01", dateTo: "2026-02-01", minAmountCents: 100, maxAmountCents: 500 }).success,
    ).toBe(true);
    expect(transactionListInput.safeParse({ dateFrom: "2026-02-01", dateTo: "2026-01-01" }).success).toBe(false);
    expect(transactionListInput.safeParse({ minAmountCents: 500, maxAmountCents: 100 }).success).toBe(false);
    expect(transactionListInput.safeParse({ minAmountCents: -1 }).success).toBe(false);
    expect(transactionListInput.safeParse({ flow: "sideways" }).success).toBe(false);
  });

  it("ignores the extra `direction` field tRPC infinite queries send", () => {
    expect(transactionListInput.safeParse({ direction: "forward", cursor: 0 }).success).toBe(true);
  });
});

describe("reportRangeInput", () => {
  it("accepts an inclusive month range up to five years", () => {
    expect(reportRangeInput.safeParse({ from: "2026-03", to: "2026-03" }).success).toBe(true);
    expect(reportRangeInput.safeParse({ from: "2021-11", to: "2026-10" }).success).toBe(true);
  });
  it("rejects reversed, too-long and malformed ranges", () => {
    expect(reportRangeInput.safeParse({ from: "2026-04", to: "2026-03" }).success).toBe(false);
    expect(reportRangeInput.safeParse({ from: "2021-10", to: "2026-10" }).success).toBe(false);
    expect(reportRangeInput.safeParse({ from: "2026-3", to: "2026-04" }).success).toBe(false);
    expect(reportRangeInput.safeParse({ from: "2026-01", to: "2026-13" }).success).toBe(false);
  });
});
