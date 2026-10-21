import type { Cents } from "./money";

export const ACCOUNT_TYPES = [
  "checking",
  "savings",
  "cash",
  "credit_card",
  "loan",
  "investment",
  "other",
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Checking",
  savings: "Savings",
  cash: "Cash",
  credit_card: "Credit card",
  loan: "Loan",
  investment: "Investment",
  other: "Other",
};

/** Display groups for the accounts page, in order. */
export const ACCOUNT_GROUPS: { label: string; types: readonly AccountType[] }[] = [
  { label: "Cash", types: ["checking", "savings", "cash"] },
  { label: "Credit cards", types: ["credit_card"] },
  { label: "Loans", types: ["loan"] },
  { label: "Investments", types: ["investment"] },
  { label: "Other", types: ["other"] },
];

/** Liabilities hold money you owe: their balance is stored as a negative number. */
export function isLiability(type: AccountType): boolean {
  return type === "credit_card" || type === "loan";
}

export type BalanceLine = { type: AccountType; balanceCents: Cents };

/**
 * Assets are the sum of asset-account balances; liabilities the sum of
 * liability-account balances (<= 0 when money is owed). Net worth is their sum.
 */
export function summarizeNetWorth(accounts: readonly BalanceLine[]) {
  let assetsCents = 0;
  let liabilitiesCents = 0;
  for (const account of accounts) {
    if (isLiability(account.type)) liabilitiesCents += account.balanceCents;
    else assetsCents += account.balanceCents;
  }
  return { assetsCents, liabilitiesCents, netWorthCents: assetsCents + liabilitiesCents };
}

/**
 * The form shows "amount owed" as a positive number for liabilities, but it is
 * stored negative. These two convert between the form and storage.
 */
export function startingBalanceToStored(type: AccountType, entered: Cents): Cents {
  return isLiability(type) ? -Math.abs(entered) : entered;
}

export function startingBalanceToEntered(type: AccountType, stored: Cents): Cents {
  return isLiability(type) ? Math.abs(stored) : stored;
}
