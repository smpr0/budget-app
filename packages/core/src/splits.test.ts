import { describe, expect, it } from "vitest";

import { MAX_SPLITS, splitRemainder, validateSplitAmounts } from "./splits";

describe("splitRemainder", () => {
  it("is what is left to assign", () => {
    expect(splitRemainder(-10_000, [-2_500, -2_500])).toBe(-5_000);
    expect(splitRemainder(10_000, [10_000])).toBe(0);
    expect(splitRemainder(-1, [])).toBe(-1);
  });
});

describe("validateSplitAmounts", () => {
  it("accepts parts that sum exactly, for expenses and income", () => {
    expect(validateSplitAmounts(-10_000, [-6_000, -4_000])).toBeNull();
    expect(validateSplitAmounts(5_000, [1, 4_999])).toBeNull();
  });
  it("needs two or more parts", () => {
    expect(validateSplitAmounts(-100, [-100])).not.toBeNull();
    expect(validateSplitAmounts(-100, [])).not.toBeNull();
  });
  it("rejects parts that don't add up", () => {
    expect(validateSplitAmounts(-10_000, [-6_000, -3_999])).toMatch(/add up/);
    expect(validateSplitAmounts(-10_000, [-6_000, -5_000])).toMatch(/add up/);
  });
  it("rejects zero and wrong-direction parts, even if they sum correctly", () => {
    expect(validateSplitAmounts(-10_000, [-10_000, 0])).toMatch(/zero/);
    expect(validateSplitAmounts(-10_000, [-15_000, 5_000])).toMatch(/same direction/);
  });
  it("caps the number of parts", () => {
    expect(validateSplitAmounts(-MAX_SPLITS - 1, Array(MAX_SPLITS + 1).fill(-1))).toMatch(/at most/);
    expect(validateSplitAmounts(-MAX_SPLITS, Array(MAX_SPLITS).fill(-1))).toBeNull();
  });
});
