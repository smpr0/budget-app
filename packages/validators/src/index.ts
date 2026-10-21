import { ACCOUNT_TYPES, isValidDateString } from "@budget/core";
import { z } from "zod";

/** Shared by forms (web + mobile) and tRPC input. */

const id = z.string().min(1).max(64);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .nullish()
    .transform((value) => value ?? null);

// Keep amounts within what a Postgres bigint of cents can hold and JS can represent exactly.
const cents = z.number().int().min(-1_000_000_000_00).max(1_000_000_000_00);

export const accountInput = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80),
  type: z.enum(ACCOUNT_TYPES),
  institution: optionalText(80),
  /** Signed, as stored: liabilities are negative. */
  openingBalanceCents: cents,
});
export type AccountInput = z.infer<typeof accountInput>;

export const accountUpdateInput = accountInput.extend({ id });

export const idInput = z.object({ id });

export const dateString = z.string().refine(isValidDateString, "Enter a valid date");

export const transactionInput = z.object({
  accountId: id,
  categoryId: id.nullable(),
  date: dateString,
  /** Signed: negative is money out, positive is money in. Zero is not allowed. */
  amountCents: cents.refine((value) => value !== 0, "Amount can't be zero"),
  merchant: z.string().trim().min(1, "Enter a merchant or description").max(120),
  notes: optionalText(500),
});
export type TransactionInput = z.infer<typeof transactionInput>;

export const transactionUpdateInput = transactionInput.extend({ id });

export const transactionListInput = z.object({
  accountId: id.optional(),
  limit: z.number().int().min(1).max(100).default(30),
  cursor: z.number().int().min(0).default(0),
});

export const categoryInput = z.object({
  groupId: id,
  name: z.string().trim().min(1, "Enter a name").max(60),
});
