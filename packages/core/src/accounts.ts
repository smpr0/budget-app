import type { Cents } from "./money";

export const ACCOUNT_TYPES = [
  "checking",
  "savings",
  "cash",
  "credit_card",
  "loan",
  "investment",
  "real_estate",
  "other",
  // Appended: the Postgres enum can only grow at the end without a rewrite.
  "vehicle",
  "valuables",
  "mortgage",
  "other_liability",
  // Made only by the Company equity form: its balance is the vested value of the company's grants.
  "company_equity",
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Checking",
  savings: "Savings",
  cash: "Cash",
  credit_card: "Credit card",
  loan: "Loan",
  investment: "Investment",
  real_estate: "Real estate",
  other: "Other asset",
  vehicle: "Vehicle",
  valuables: "Valuables",
  mortgage: "Mortgage",
  other_liability: "Other liability",
  company_equity: "Company equity",
};

export type AccountGroupKey =
  | "credit_cards"
  | "cash"
  | "loans"
  | "investments"
  | "real_estate"
  | "other"
  | "other_liabilities";

/** Display groups for the accounts page, in order. A group is entirely assets or entirely liabilities. */
export const ACCOUNT_GROUPS: {
  key: AccountGroupKey;
  label: string;
  types: readonly AccountType[];
  side: "asset" | "liability";
}[] = [
  { key: "credit_cards", label: "Credit cards", types: ["credit_card"], side: "liability" },
  { key: "cash", label: "Cash", types: ["checking", "savings", "cash"], side: "asset" },
  { key: "loans", label: "Loans", types: ["loan", "mortgage"], side: "liability" },
  { key: "other_liabilities", label: "Other liabilities", types: ["other_liability"], side: "liability" },
  { key: "investments", label: "Investments", types: ["investment", "company_equity"], side: "asset" },
  { key: "real_estate", label: "Real estate", types: ["real_estate"], side: "asset" },
  { key: "other", label: "Other assets", types: ["vehicle", "valuables", "other"], side: "asset" },
];

export function accountGroupOf(type: AccountType) {
  return ACCOUNT_GROUPS.find((group) => group.types.includes(type))!;
}

/** Liabilities hold money you owe: their balance is stored as a negative number. */
export function isLiability(type: AccountType): boolean {
  return type === "credit_card" || type === "loan" || type === "mortgage" || type === "other_liability";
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
