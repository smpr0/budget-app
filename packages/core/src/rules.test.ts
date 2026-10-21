import { describe, expect, it } from "vitest";

import { categoryFromRules, ruleMatches, type CategorizationRule } from "./rules";

const rule = (overrides: Partial<CategorizationRule> = {}): CategorizationRule => ({
  merchantMatch: "contains",
  merchantValue: "uber",
  direction: null,
  minAmountCents: null,
  maxAmountCents: null,
  categoryId: "transport",
  ...overrides,
});

describe("ruleMatches", () => {
  it("contains ignores case and extra spacing", () => {
    expect(ruleMatches(rule(), { merchant: "UBER   *TRIP 1234", amountCents: -1500 })).toBe(true);
    expect(ruleMatches(rule(), { merchant: "Lyft", amountCents: -1500 })).toBe(false);
  });

  it("equals and startsWith", () => {
    expect(ruleMatches(rule({ merchantMatch: "equals" }), { merchant: " Uber ", amountCents: -1 })).toBe(true);
    expect(ruleMatches(rule({ merchantMatch: "equals" }), { merchant: "Uber Eats", amountCents: -1 })).toBe(false);
    expect(ruleMatches(rule({ merchantMatch: "startsWith" }), { merchant: "Uber Eats", amountCents: -1 })).toBe(true);
    expect(ruleMatches(rule({ merchantMatch: "startsWith" }), { merchant: "Not Uber", amountCents: -1 })).toBe(false);
  });

  it("never matches an empty value", () => {
    expect(ruleMatches(rule({ merchantValue: "  " }), { merchant: "anything", amountCents: -1 })).toBe(false);
  });

  it("filters by direction", () => {
    expect(ruleMatches(rule({ direction: "expense" }), { merchant: "Uber", amountCents: 500 })).toBe(false);
    expect(ruleMatches(rule({ direction: "expense" }), { merchant: "Uber", amountCents: -500 })).toBe(true);
    expect(ruleMatches(rule({ direction: "income" }), { merchant: "Uber", amountCents: 500 })).toBe(true);
    expect(ruleMatches(rule({ direction: "income" }), { merchant: "Uber", amountCents: -500 })).toBe(false);
  });

  it("filters by absolute amount, inclusive", () => {
    const r = rule({ minAmountCents: 1000, maxAmountCents: 2000 });
    expect(ruleMatches(r, { merchant: "Uber", amountCents: -999 })).toBe(false);
    expect(ruleMatches(r, { merchant: "Uber", amountCents: -1000 })).toBe(true);
    expect(ruleMatches(r, { merchant: "Uber", amountCents: 2000 })).toBe(true);
    expect(ruleMatches(r, { merchant: "Uber", amountCents: -2001 })).toBe(false);
  });
});

describe("categoryFromRules", () => {
  it("uses the first matching rule", () => {
    const rules = [
      rule({ merchantValue: "uber eats", categoryId: "restaurants" }),
      rule({ categoryId: "transport" }),
    ];
    expect(categoryFromRules(rules, { merchant: "Uber Eats", amountCents: -2000 })).toBe("restaurants");
    expect(categoryFromRules(rules, { merchant: "Uber trip", amountCents: -2000 })).toBe("transport");
  });

  it("returns null when nothing matches", () => {
    expect(categoryFromRules([rule()], { merchant: "Coffee", amountCents: -400 })).toBeNull();
    expect(categoryFromRules([], { merchant: "Uber", amountCents: -400 })).toBeNull();
  });
});
