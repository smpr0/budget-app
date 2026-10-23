import { type AccountType, isLiability } from "./accounts";

export type ManualAccountKindKey =
  | "cash"
  | "investments"
  | "real_estate"
  | "vehicles"
  | "valuables"
  | "other_assets"
  | "credit_card"
  | "mortgage"
  | "loans"
  | "other_liabilities";

export type ManualAccountKind = {
  key: ManualAccountKindKey;
  label: string;
  side: "asset" | "liability";
  /** The account types this kind can create. More than one means the form lets the person choose. */
  types: readonly AccountType[];
};

/** The "Add manual account" list, in display order: assets first, then liabilities. */
export const MANUAL_ACCOUNT_KINDS: readonly ManualAccountKind[] = [
  { key: "cash", label: "Cash", side: "asset", types: ["checking", "savings", "cash"] },
  { key: "investments", label: "Investments", side: "asset", types: ["investment"] },
  { key: "real_estate", label: "Real estate", side: "asset", types: ["real_estate"] },
  { key: "vehicles", label: "Vehicles", side: "asset", types: ["vehicle"] },
  { key: "valuables", label: "Valuables", side: "asset", types: ["valuables"] },
  { key: "other_assets", label: "Other assets", side: "asset", types: ["other"] },
  { key: "credit_card", label: "Credit card", side: "liability", types: ["credit_card"] },
  { key: "mortgage", label: "Mortgage", side: "liability", types: ["mortgage"] },
  { key: "loans", label: "Loans", side: "liability", types: ["loan"] },
  { key: "other_liabilities", label: "Other liabilities", side: "liability", types: ["other_liability"] },
];

/** The types a person can pick by hand (company equity has its own form). */
export const MANUAL_ACCOUNT_TYPES: readonly AccountType[] = MANUAL_ACCOUNT_KINDS.flatMap((kind) => kind.types);

/** The kinds behind the "Real estate, crypto, and more" tile on the Add account screen. */
export const MORE_ACCOUNT_KINDS: readonly ManualAccountKindKey[] = [
  "real_estate",
  "vehicles",
  "valuables",
  "other_assets",
  "other_liabilities",
];

const BANKING_TYPES: readonly AccountType[] = ["checking", "savings", "cash", "credit_card"];
const INVESTMENT_LOAN_TYPES: readonly AccountType[] = ["investment", "loan", "mortgage"];

/** How many accounts sit behind each tile of the Add account screen ("24 added"). Connected means linked to a bank. */
export function addAccountCounts(accounts: readonly { type: AccountType; plaidItemId: string | null }[]) {
  let banking = 0;
  let investmentsLoans = 0;
  let more = 0;
  for (const account of accounts) {
    const connected = account.plaidItemId !== null;
    if (connected && BANKING_TYPES.includes(account.type)) banking++;
    else if (connected && INVESTMENT_LOAN_TYPES.includes(account.type)) investmentsLoans++;
    else if (!connected && ["real_estate", "vehicle", "valuables", "other", "other_liability"].includes(account.type)) more++;
  }
  return { banking, investmentsLoans, more };
}

/** The label and help text under the balance field of the account form. */
export function balanceFieldText(type: AccountType): { label: string; help: string } {
  if (isLiability(type)) {
    return { label: "Starting amount owed", help: "What you owed before your first transaction. Enter it as a positive number." };
  }
  if (type === "real_estate" || type === "vehicle" || type === "valuables") {
    return {
      label: "Estimated value",
      help: "What it is worth today. Adjust it with a transaction when the value changes.",
    };
  }
  return { label: "Starting balance", help: "The balance before your first transaction. Transactions you add change it from here." };
}
