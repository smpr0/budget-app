import { describe, expect, it } from "vitest";
import { assertGoalAllocation, availableGoalFunds } from "./goal-allocations";

describe("account-backed goal funds", () => {
  it("leaves unassigned dollars available across multiple savings buckets", () => {
    const funds = { balanceCents: 1_000_000, allocatedCents: 800_000, reservedCents: 0 };
    expect(availableGoalFunds(funds)).toBe(200_000);
    expect(() => assertGoalAllocation(funds, 200_000)).not.toThrow();
    expect(() => assertGoalAllocation(funds, 200_001)).toThrow("Not enough");
  });
  it("exposes a shortfall after the real balance drops", () => {
    const funds = { balanceCents: 700_000, allocatedCents: 800_000, reservedCents: 0 };
    expect(availableGoalFunds(funds)).toBe(-100_000);
    expect(() => assertGoalAllocation(funds, 1)).toThrow();
  });
  it("reserves card spending until the funding payment settles", () => {
    expect(availableGoalFunds({ balanceCents: 200_000, allocatedCents: 150_000, reservedCents: 50_000 })).toBe(0);
    expect(availableGoalFunds({ balanceCents: 150_000, allocatedCents: 150_000, reservedCents: 0 })).toBe(0);
  });
  it("rejects fractional, unsafe, negative claims and invalid assignments", () => {
    const funds = { balanceCents: 100, allocatedCents: 0, reservedCents: 0 };
    for (const amount of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => assertGoalAllocation(funds, amount)).toThrow();
    }
    expect(() => availableGoalFunds({ ...funds, allocatedCents: -1 })).toThrow();
    expect(() => availableGoalFunds({ ...funds, reservedCents: 0.1 })).toThrow();
  });
});
