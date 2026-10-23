import { type AccountType, isLiability } from "./accounts";
import type { Cents } from "./money";

/** Where a linked bank connection stands. `login_required` means the person must sign in to the bank again. */
export const PLAID_ITEM_STATUSES = ["ok", "login_required", "error"] as const;
export type PlaidItemStatus = (typeof PLAID_ITEM_STATUSES)[number];

/** A decimal dollar amount as Plaid sends it (at most two decimals), to cents without floating-point drift. */
function dollarsToCents(amount: number | string): Cents {
  const value = Number(amount);
  if (!Number.isFinite(value)) throw new Error("Not a valid amount");
  // toFixed rounds the decimal text, so 12.34 is exactly 1234 (12.34 * 100 would be 1233.9999999999998).
  const [whole, fraction] = Math.abs(value).toFixed(2).split(".") as [string, string];
  const cents = Number(whole) * 100 + Number(fraction);
  return value < 0 ? -cents : cents;
}

/**
 * Plaid reports money out as a positive amount and money in as negative. We store money out as negative, so the sign
 * flips. Zero stays zero (never negative zero).
 */
export function plaidAmountToCents(amount: number | string): Cents {
  const cents = dollarsToCents(amount);
  return cents === 0 ? 0 : -cents;
}

/**
 * A bank's current balance as we store it. Plaid reports a credit card or loan as the amount owed (positive), which
 * we store negative; a negative amount owed is a credit in the person's favour and is stored positive.
 */
export function plaidBalanceToStored(type: AccountType, balance: number | string): Cents {
  const cents = dollarsToCents(balance);
  const stored = isLiability(type) ? -cents : cents;
  return stored === 0 ? 0 : stored;
}

/** Plaid's account type and subtype mapped to ours. Anything unrecognised becomes "other". */
export function mapPlaidAccountType(type: string | null | undefined, subtype: string | null | undefined): AccountType {
  const sub = (subtype ?? "").toLowerCase();
  switch ((type ?? "").toLowerCase()) {
    case "depository":
      return ["savings", "money market", "cd", "hsa"].includes(sub) ? "savings" : "checking";
    case "credit":
      return "credit_card";
    case "loan":
      return sub === "mortgage" ? "mortgage" : "loan";
    case "investment":
    case "brokerage":
      return "investment";
    default:
      return "other";
  }
}

/**
 * What to store as an account's opening balance so that opening + the sum of its transactions equals the bank's
 * current balance. Both numbers are signed as we store them.
 */
export function openingBalanceFor(currentBalanceCents: Cents, transactionsSumCents: Cents): Cents {
  return currentBalanceCents - transactionsSumCents;
}

/** The text to show for a transaction: Plaid's cleaned-up merchant name when it has one, else the raw description. */
export function plaidMerchant(merchantName: string | null | undefined, name: string | null | undefined): string {
  const merchant = (merchantName ?? "").trim() || (name ?? "").trim();
  return merchant === "" ? "Unknown" : merchant.slice(0, 120);
}
