import type { Cents } from "./money";

export const MAX_SPLITS = 20;

/** Cents of `total` not yet assigned to a split. Zero means the splits add up. */
export function splitRemainder(total: Cents, splitAmounts: readonly Cents[]): Cents {
  return total - splitAmounts.reduce((sum, amount) => sum + amount, 0);
}

/**
 * Checks that splits can replace a single category on a transaction: 2 to MAX_SPLITS parts, each non-zero with
 * the same sign as the total, summing to it exactly. Returns an error message, or null when valid.
 */
export function validateSplitAmounts(total: Cents, splitAmounts: readonly Cents[]): string | null {
  if (splitAmounts.length < 2) return "A split needs at least two parts";
  if (splitAmounts.length > MAX_SPLITS) return `A split can have at most ${MAX_SPLITS} parts`;
  if (splitAmounts.some((amount) => amount === 0)) return "Split amounts can't be zero";
  if (splitAmounts.some((amount) => Math.sign(amount) !== Math.sign(total))) {
    return "Every part must be in the same direction as the transaction";
  }
  if (splitRemainder(total, splitAmounts) !== 0) return "The parts must add up to the transaction amount";
  return null;
}
