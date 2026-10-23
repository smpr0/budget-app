/** Account-backed savings buckets. Amounts are integer cents; no balances are mutated here. */
export type GoalFunds = {
  balanceCents: number;
  allocatedCents: number;
  reservedCents: number;
};

/** Preserve a negative availability so callers can explain and repair shortfalls. */
export function availableGoalFunds(funds: GoalFunds): number {
  for (const amount of Object.values(funds)) {
    if (!Number.isSafeInteger(amount)) throw new Error("Amounts must be safe integer cents");
  }
  if (funds.allocatedCents < 0 || funds.reservedCents < 0) throw new Error("Claims cannot be negative");
  const available = funds.balanceCents - funds.allocatedCents - funds.reservedCents;
  if (!Number.isSafeInteger(available)) throw new Error("Amount exceeds supported range");
  return available;
}

/** Validate an explicit assignment against availability calculated under the API's account lock. */
export function assertGoalAllocation(funds: GoalFunds, amountCents: number): void {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("Enter a positive amount in cents");
  if (amountCents > availableGoalFunds(funds)) throw new Error("Not enough funds available to assign");
}
