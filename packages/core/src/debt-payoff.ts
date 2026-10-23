export type DebtInput = { id: string; principalCents: number; aprBps: number; paymentCents: number };
export type DebtStrategy = "planned" | "avalanche" | "snowball";

/** Monthly amortization estimate. Interest rounded half-up using integer arithmetic, no new borrowing. */
export function debtPayoff(debts: readonly DebtInput[], strategy: DebtStrategy, extraMonthlyCents = 0, extraOnceCents = 0) {
  const values = debts.flatMap((debt) => [debt.principalCents, debt.aprBps, debt.paymentCents]).concat(extraMonthlyCents, extraOnceCents);
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0) || new Set(debts.map((debt) => debt.id)).size !== debts.length) throw new Error("Invalid debt inputs");
  const rows = debts.map((debt) => ({ ...debt, remainingCents: debt.principalCents, interestCents: 0, paidOffMonth: debt.principalCents === 0 ? 0 : null as number | null }));
  const budget = debts.reduce((sum, debt) => sum + debt.paymentCents, 0) + (strategy === "planned" ? 0 : extraMonthlyCents);
  const timeline: { month: number; remainingCents: number }[] = [{ month: 0, remainingCents: rows.reduce((sum, row) => sum + row.remainingCents, 0) }];
  for (let month = 1; month <= 1200 && rows.some((row) => row.remainingCents > 0); month++) {
    let remainingBudget = budget + (month === 1 && strategy !== "planned" ? extraOnceCents : 0);
    for (const row of rows) {
      if (row.remainingCents === 0) continue;
      const interest = Number((BigInt(row.remainingCents) * BigInt(row.aprBps) + BigInt(60_000)) / BigInt(120_000));
      row.interestCents += interest;
      row.remainingCents += interest;
      if (!Number.isSafeInteger(row.remainingCents) || !Number.isSafeInteger(row.interestCents)) throw new Error("Projection exceeds supported range");
      const payment = Math.min(row.remainingCents, row.paymentCents);
      row.remainingCents -= payment;
      remainingBudget -= payment;
    }
    if (strategy !== "planned") {
      const ordered = rows.filter((row) => row.remainingCents > 0).sort((a, b) => strategy === "avalanche" ? b.aprBps - a.aprBps || a.id.localeCompare(b.id) : a.remainingCents - b.remainingCents || a.id.localeCompare(b.id));
      for (const row of ordered) {
        const payment = Math.min(row.remainingCents, Math.max(0, remainingBudget));
        row.remainingCents -= payment;
        remainingBudget -= payment;
      }
    }
    for (const row of rows) if (row.remainingCents === 0 && row.paidOffMonth === null) row.paidOffMonth = month;
    timeline.push({ month, remainingCents: rows.reduce((sum, row) => sum + row.remainingCents, 0) });
  }
  return { accounts: rows, timeline, months: rows.every((row) => row.remainingCents === 0) ? timeline.length - 1 : null, interestCents: rows.reduce((sum, row) => sum + row.interestCents, 0) };
}
