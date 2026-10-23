import { describe, expect, it } from "vitest";

import { ACCOUNT_TYPES, isLiability } from "./accounts";
import { addAccountCounts, balanceFieldText, MANUAL_ACCOUNT_KINDS, MANUAL_ACCOUNT_TYPES, MORE_ACCOUNT_KINDS } from "./add-account";

describe("MANUAL_ACCOUNT_KINDS", () => {
  it("covers every account type except company equity once, on the side that matches isLiability", () => {
    const all = MANUAL_ACCOUNT_KINDS.flatMap((kind) => kind.types);
    expect([...all].sort()).toEqual(ACCOUNT_TYPES.filter((type) => type !== "company_equity").sort());
    expect(MANUAL_ACCOUNT_TYPES).toEqual(all);
    for (const kind of MANUAL_ACCOUNT_KINDS) {
      for (const type of kind.types) expect(isLiability(type)).toBe(kind.side === "liability");
    }
  });

  it("lists assets before liabilities", () => {
    const sides = MANUAL_ACCOUNT_KINDS.map((kind) => kind.side);
    expect(sides.indexOf("liability")).toBeGreaterThan(sides.lastIndexOf("asset"));
  });

  it("only offers kinds that exist in the 'more' tile", () => {
    const keys = MANUAL_ACCOUNT_KINDS.map((kind) => kind.key);
    for (const key of MORE_ACCOUNT_KINDS) expect(keys).toContain(key);
  });
});

describe("addAccountCounts", () => {
  it("counts connected banking, connected investments and loans, and manual 'more' accounts apart", () => {
    const counts = addAccountCounts([
      { type: "checking", plaidItemId: "item-1" },
      { type: "credit_card", plaidItemId: "item-1" },
      { type: "checking", plaidItemId: null },
      { type: "investment", plaidItemId: "item-2" },
      { type: "mortgage", plaidItemId: "item-2" },
      { type: "real_estate", plaidItemId: null },
      { type: "vehicle", plaidItemId: null },
      { type: "other_liability", plaidItemId: null },
    ]);
    expect(counts).toEqual({ banking: 2, investmentsLoans: 2, more: 3 });
  });

  it("is zero with no accounts", () => {
    expect(addAccountCounts([])).toEqual({ banking: 0, investmentsLoans: 0, more: 0 });
  });
});

describe("balanceFieldText", () => {
  it("asks for the amount owed on liabilities", () => {
    expect(balanceFieldText("mortgage").label).toBe("Starting amount owed");
    expect(balanceFieldText("other_liability").label).toBe("Starting amount owed");
  });

  it("asks for an estimated value on property, vehicles and valuables", () => {
    for (const type of ["real_estate", "vehicle", "valuables"] as const) {
      expect(balanceFieldText(type).label).toBe("Estimated value");
    }
  });

  it("asks for a starting balance otherwise", () => {
    expect(balanceFieldText("checking").label).toBe("Starting balance");
  });
});
