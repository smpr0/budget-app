import { describe, expect, it } from "vitest";

import { buildAccountInput, buildBudgetInput, buildTransactionInput } from "./forms";

describe("buildBudgetInput", () => {
  const budget = { categoryId: "cat1", month: "2026-03", amount: "250", rollover: true };

  it("converts the amount to cents and keeps the rollover choice", () => {
    expect(buildBudgetInput(budget)).toEqual({
      ok: true,
      value: { categoryId: "cat1", month: "2026-03", amountCents: 25000, rollover: true },
    });
  });

  it("treats an empty amount as zero", () => {
    expect(buildBudgetInput({ ...budget, amount: "" })).toMatchObject({ ok: true, value: { amountCents: 0 } });
  });

  it("rejects unreadable and negative amounts", () => {
    expect(buildBudgetInput({ ...budget, amount: "lots" })).toMatchObject({ ok: false });
    expect(buildBudgetInput({ ...budget, amount: "-5" })).toEqual({ ok: false, error: "Budget can't be negative" });
  });

  it("rejects a malformed month", () => {
    expect(buildBudgetInput({ ...budget, month: "March" })).toMatchObject({ ok: false });
  });
});

const base = {
  accountId: "acc1",
  categoryId: null,
  date: "2026-03-07",
  kind: "expense" as const,
  amount: "12.50",
  merchant: "Corner Cafe",
  notes: "",
};

describe("buildTransactionInput", () => {
  it("stores an expense as negative cents", () => {
    const result = buildTransactionInput(base);
    expect(result).toMatchObject({ ok: true, value: { amountCents: -1250, notes: null, merchant: "Corner Cafe" } });
  });

  it("stores income as positive cents", () => {
    expect(buildTransactionInput({ ...base, kind: "income" })).toMatchObject({ ok: true, value: { amountCents: 1250 } });
  });

  it("ignores a minus sign typed by the user: the toggle decides the direction", () => {
    expect(buildTransactionInput({ ...base, amount: "-12.50" })).toMatchObject({ ok: true, value: { amountCents: -1250 } });
  });

  it("never goes through floating point", () => {
    expect(buildTransactionInput({ ...base, amount: "0.29" })).toMatchObject({ ok: true, value: { amountCents: -29 } });
  });

  it("needs an account", () => {
    expect(buildTransactionInput({ ...base, accountId: null })).toEqual({ ok: false, error: "Choose an account" });
  });

  it("rejects an unreadable amount", () => {
    expect(buildTransactionInput({ ...base, amount: "abc" })).toMatchObject({ ok: false });
    expect(buildTransactionInput({ ...base, amount: "" })).toMatchObject({ ok: false });
  });

  it("rejects a zero amount", () => {
    expect(buildTransactionInput({ ...base, amount: "0" })).toEqual({ ok: false, error: "Amount can't be zero" });
  });

  it("rejects an impossible date and a missing merchant", () => {
    expect(buildTransactionInput({ ...base, date: "2026-02-30" })).toEqual({ ok: false, error: "Enter a valid date" });
    expect(buildTransactionInput({ ...base, merchant: "   " })).toMatchObject({ ok: false });
  });

  it("keeps the notes when given", () => {
    expect(buildTransactionInput({ ...base, notes: " lunch " })).toMatchObject({ ok: true, value: { notes: "lunch" } });
  });
});

describe("buildAccountInput", () => {
  const account = { name: "Everyday", type: "checking" as const, institution: "", startingBalance: "1,250.00" };

  it("stores an asset balance as typed", () => {
    expect(buildAccountInput(account)).toMatchObject({
      ok: true,
      value: { name: "Everyday", institution: null, openingBalanceCents: 125000 },
    });
  });

  it("stores the amount owed on a credit card as a negative balance", () => {
    expect(buildAccountInput({ ...account, type: "credit_card", startingBalance: "300" })).toMatchObject({
      ok: true,
      value: { openingBalanceCents: -30000 },
    });
  });

  it("treats an empty balance as zero", () => {
    expect(buildAccountInput({ ...account, startingBalance: "" })).toMatchObject({ ok: true, value: { openingBalanceCents: 0 } });
  });

  it("rejects an unreadable balance and a missing name", () => {
    expect(buildAccountInput({ ...account, startingBalance: "lots" })).toMatchObject({ ok: false });
    expect(buildAccountInput({ ...account, name: " " })).toEqual({ ok: false, error: "Enter a name" });
  });
});
