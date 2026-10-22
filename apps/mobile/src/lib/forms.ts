import {
  type AccountType,
  parseAmountToCents,
  startingBalanceToStored,
} from "@budget/core";
import { accountInput, budgetSetInput, transactionInput } from "@budget/validators";

export type FormResult<T> = { ok: true; value: T } | { ok: false; error: string };

const firstMessage = (issues: { message: string }[]) => issues[0]?.message ?? "Check the form and try again";

/**
 * Turns what was typed into a transaction the API accepts. The amount is typed without a sign: "expense" stores it
 * as money out, "income" as money in. The same Zod schema as the server checks the rest.
 */
export function buildTransactionInput(fields: {
  accountId: string | null;
  categoryId: string | null;
  date: string;
  kind: "expense" | "income";
  amount: string;
  merchant: string;
  notes: string;
}): FormResult<ReturnType<typeof transactionInput.parse>> {
  if (!fields.accountId) return { ok: false, error: "Choose an account" };
  const cents = parseAmountToCents(fields.amount);
  if (cents === null) return { ok: false, error: "Enter an amount like 12.50" };

  const parsed = transactionInput.safeParse({
    accountId: fields.accountId,
    categoryId: fields.categoryId,
    date: fields.date.trim(),
    amountCents: fields.kind === "expense" ? -Math.abs(cents) : Math.abs(cents),
    merchant: fields.merchant,
    notes: fields.notes,
  });
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: firstMessage(parsed.error.issues) };
}

/** A monthly budget from `month` onward. An empty amount means zero; a negative amount is rejected. */
export function buildBudgetInput(fields: {
  categoryId: string;
  month: string;
  amount: string;
  rollover: boolean;
}): FormResult<ReturnType<typeof budgetSetInput.parse>> {
  const cents = fields.amount.trim() === "" ? 0 : parseAmountToCents(fields.amount);
  if (cents === null) return { ok: false, error: "Enter an amount like 250 or 250.00" };

  const parsed = budgetSetInput.safeParse({
    categoryId: fields.categoryId,
    month: fields.month,
    amountCents: cents,
    rollover: fields.rollover,
  });
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: firstMessage(parsed.error.issues) };
}

/** Liability accounts (credit cards, loans) are typed as "amount owed", a positive number, and stored negative. */
export function buildAccountInput(fields: {
  name: string;
  type: AccountType;
  institution: string;
  startingBalance: string;
}): FormResult<ReturnType<typeof accountInput.parse>> {
  // An empty balance means zero.
  const entered = fields.startingBalance.trim() === "" ? 0 : parseAmountToCents(fields.startingBalance);
  if (entered === null) return { ok: false, error: "Enter a balance like 1250.00" };

  const parsed = accountInput.safeParse({
    name: fields.name,
    type: fields.type,
    institution: fields.institution,
    openingBalanceCents: startingBalanceToStored(fields.type, entered),
  });
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: firstMessage(parsed.error.issues) };
}
