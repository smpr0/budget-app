import { isLiability, type AccountType } from "./accounts";

/** Only explicitly liquid account types fund the cash scenario. */
export function forecastStartingBalances(accounts: readonly { type: AccountType; balanceCents: number }[]) {
  return accounts.reduce((totals, account) => {
    if (isLiability(account.type)) totals.liabilitiesCents -= account.balanceCents;
    else if (["checking", "savings", "cash"].includes(account.type)) totals.cashCents += account.balanceCents;
    else totals.otherAssetsCents += account.balanceCents;
    return totals;
  }, { cashCents: 0, otherAssetsCents: 0, liabilitiesCents: 0 });
}

/** A deliberately simple nominal cash scenario; liabilities stay fixed until explicitly modeled. */
export function forecastCash(input: { cashCents: number; otherAssetsCents: number; liabilitiesCents: number; monthlyIncomeCents: number; monthlyExpensesCents: number; annualGrowthBps: number; months: number }) {
  if (Object.values(input).some((value) => !Number.isSafeInteger(value)) || input.months < 1 || input.months > 600 || input.annualGrowthBps < 0 || input.annualGrowthBps > 2000) throw new Error("Invalid forecast assumptions");
  let cash = input.cashCents;
  const rows = [];
  for (let month = 1; month <= input.months; month++) {
    const growth = cash > 0 ? Number((BigInt(cash) * BigInt(input.annualGrowthBps) + BigInt(60000)) / BigInt(120000)) : 0;
    cash += growth + input.monthlyIncomeCents - input.monthlyExpensesCents;
    const netWorthCents = cash + input.otherAssetsCents - input.liabilitiesCents;
    if (!Number.isSafeInteger(netWorthCents)) throw new Error("Projection exceeds supported range");
    rows.push({ month, cashCents: cash, netWorthCents, shortfallCents: Math.max(0, -cash) });
  }
  return rows;
}
