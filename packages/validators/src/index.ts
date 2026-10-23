import {
  ACCOUNT_TYPES,
  BREAKDOWN_PERIOD_IDS,
  BUDGET_SCOPES,
  BUDGET_SYSTEMS,
  DASHBOARD_WIDGET_IDS,
  DEFAULT_TRANSACTION_SORT,
  EQUITY_COMPANY_STATUSES,
  EQUITY_EMPLOYMENT_STATUSES,
  EQUITY_FUNDING_ROUNDS,
  EQUITY_GRANT_TYPES,
  EQUITY_VALUATION_METHODS,
  EQUITY_VESTING_FREQUENCIES,
  FLEX_BUCKETS,
  NET_WORTH_RANGES,
  TRANSACTION_SORT_IDS,
  UNCATEGORIZED_CATEGORY_ID,
  isValidDateString,
  isValidMonthString,
  MAX_REPORT_MONTHS,
  MAX_SPLITS,
  merchantKey,
  monthsBetween,
  NET_WORTH_CHART_RANGE_IDS,
  RECURRING_FREQUENCIES,
  RECURRING_KINDS,
  RULE_DIRECTIONS,
  RULE_MATCH_TYPES,
} from "@budget/core";
import { z } from "zod";

export * from "./cash-flow";

/** Shared by forms (web + mobile) and tRPC input. */

/**
 * The shortest password accepted when creating one or changing it. Signing in has no length rule, so people who made
 * an 8 or 9 character password earlier can still get in (and are asked for a longer one when they change it). The
 * server also checks new passwords against known breaches in production.
 */
export const MIN_PASSWORD_LENGTH = 10;

/**
 * A 6-digit code from an authenticator app, cleaned up: spaces and dashes are removed ("123 456" is fine). Returns the
 * six digits, or null when what was typed isn't one.
 */
export function normalizeTotpCode(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

/**
 * A one-time recovery code as shown when two-factor sign-in was turned on (for example "abcde-fghij"), trimmed.
 * Returns null when it is clearly too short to be one. Case is kept: the server decides whether it matches.
 */
export function normalizeRecoveryCode(input: string): string | null {
  const code = input.trim();
  return code.length >= 8 && !/\s/.test(code) ? code : null;
}

/** Proof it is really you before something sensitive: the password, plus a 6-digit code when two-factor is on. */
export const reauthInput = z.object({ password: z.string().min(1).max(200), code: z.string().max(20).optional() });
export const deleteAccountInput = reauthInput.extend({ confirmEmail: z.string().trim().min(1).max(320) });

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
  /** Credit cards only. Omitted leaves it as it is; null removes it. Ignored (cleared) for other account types. */
  creditLimitCents: z.number().int().min(1, "Enter a limit above zero").max(1_000_000_000_00).nullable().optional(),
});
export type AccountInput = z.infer<typeof accountInput>;

export const accountUpdateInput = accountInput.extend({ id });

export const creditLimitInput = z.object({
  id,
  creditLimitCents: z.number().int().min(1, "Enter a limit above zero").max(1_000_000_000_00).nullable(),
});

export const idInput = z.object({ id });

// ---------- Company equity ----------

/** A share price in micro-dollars (1 = $0.000001); at most about $1,000 a share keeps value maths exact. */
const priceMicros = z.number().int().min(0).max(1_000_000_000_000);
const equityDate = z.string().refine(isValidDateString, "Enter a valid date");
const shareCount = z.number().int().min(1, "Enter a number of shares above zero").max(10_000_000_000);

const equityCompanyFields = {
  name: z.string().trim().min(1, "Enter the company name").max(80),
  status: z.enum(EQUITY_COMPANY_STATUSES),
  employmentStatus: z.enum(EQUITY_EMPLOYMENT_STATUSES).nullish().transform((value) => value ?? null),
  startDate: equityDate.nullish().transform((value) => value ?? null),
  fmvPriceMicros: priceMicros.nullish().transform((value) => value ?? null),
  preferredPriceMicros: priceMicros.nullish().transform((value) => value ?? null),
  customPriceMicros: priceMicros.nullish().transform((value) => value ?? null),
  latestFundingRound: z.enum(EQUITY_FUNDING_ROUNDS).nullish().transform((value) => value ?? null),
  fullyDilutedShares: shareCount.nullish().transform((value) => value ?? null),
};

export const equityCompanyInput = z.object({
  ...equityCompanyFields,
  /** Fixed once the company exists. */
  valuationMethod: z.enum(EQUITY_VALUATION_METHODS),
  /** Link an existing asset account instead of creating one for this company. */
  linkedAccountId: id.nullish().transform((value) => value ?? null),
});
export type EquityCompanyInput = z.infer<typeof equityCompanyInput>;

/** Everything about a company except its valuation method and account, which can't change. */
export const equityCompanyUpdateInput = z.object({ id, ...equityCompanyFields });

export const equityGrantInput = z
  .object({
    companyId: id,
    type: z.enum(EQUITY_GRANT_TYPES),
    quantity: shareCount,
    strikePriceMicros: priceMicros.nullish().transform((value) => value ?? null),
    grantDate: equityDate,
    cliffMonths: z.number().int().min(0).max(240).default(0),
    vestingMonths: z.number().int().min(0).max(240).default(0),
    vestingFrequency: z.enum(EQUITY_VESTING_FREQUENCIES).default("monthly"),
  })
  .refine((grant) => grant.cliffMonths <= grant.vestingMonths, { message: "The cliff can't be longer than the vesting period", path: ["cliffMonths"] })
  .refine((grant) => grant.type !== "options" || grant.strikePriceMicros !== null, { message: "Enter the strike price", path: ["strikePriceMicros"] });
export type EquityGrantInput = z.infer<typeof equityGrantInput>;

export const accountPrivateInput = z.object({ id, isPrivate: z.boolean() });

export const householdRenameInput = z.object({ name: z.string().trim().min(1, "Enter a name").max(60) });
/** An invite link's secret part, as it appears in `/join/<token>`. */
export const householdTokenInput = z.object({ token: z.string().trim().min(20).max(100) });
export const householdMemberInput = z.object({ userId: id });
/** An invite link, optionally emailed to the person it is for. */
export const householdInviteInput = z.object({ email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(254)).optional() }).optional();

/** Leave `itemId` out to connect a new bank; pass it to sign in again to an existing connection. */
export const bankLinkTokenInput = z.object({ itemId: id.optional() }).optional();

/** What Plaid Link hands back after someone signs in to their bank. */
export const bankExchangeInput = z.object({ publicToken: z.string().min(1).max(500) });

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

/** Pass `UNCATEGORIZED` as `categoryId` to match transactions without a category. */
export const UNCATEGORIZED = UNCATEGORIZED_CATEGORY_ID;

export const transactionListInput = z
  .object({
    accountId: id.optional(),
    categoryId: id.optional(),
    /** Lists match any of their values (OR); different filters combine with AND. `categoryIds` may include `UNCATEGORIZED`. */
    accountIds: z.array(id).max(200).optional(),
    categoryIds: z.array(id).max(500).optional(),
    merchants: z.array(z.string().trim().min(1).max(120)).max(200).optional(),
    /** Flags: true keeps only matching transactions, false leaves them out, omitted doesn't filter. */
    hasNotes: z.boolean().optional(),
    isSplit: z.boolean().optional(),
    isTransfer: z.boolean().optional(),
    fromBank: z.boolean().optional(),
    /** true: only reviewed; false: only those that still need review. */
    reviewed: z.boolean().optional(),
    sort: z.enum(TRANSACTION_SORT_IDS).default(DEFAULT_TRANSACTION_SORT),
    search: z.string().trim().max(120).optional(),
    dateFrom: dateString.optional(),
    dateTo: dateString.optional(),
    // Not "direction": tRPC infinite queries add their own `direction: "forward"` field to the input.
    flow: z.enum(["expense", "income"]).optional(),
    /** Compared against the absolute amount, so the same range works for money in and out. */
    minAmountCents: cents.min(0).optional(),
    maxAmountCents: cents.min(0).optional(),
    limit: z.number().int().min(1).max(100).default(30),
    cursor: z.number().int().min(0).default(0),
  })
  .refine((v) => !v.dateFrom || !v.dateTo || v.dateFrom <= v.dateTo, {
    message: "Start date must be on or before the end date",
    path: ["dateTo"],
  })
  .refine(
    (v) => v.minAmountCents === undefined || v.maxAmountCents === undefined || v.minAmountCents <= v.maxAmountCents,
    { message: "Minimum can't be above the maximum", path: ["maxAmountCents"] },
  );
export type TransactionListInput = z.infer<typeof transactionListInput>;

export const transactionMerchantsInput = z.object({
  search: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(1000).default(500),
});

export const transactionBulkIdsInput = z.object({ ids: z.array(id).min(1).max(200) });

/** Edit multiple: only the fields present change. `categoryId: null` clears the category, `notes: null` clears the notes. */
export const transactionBulkUpdateInput = transactionBulkIdsInput
  .extend({
    merchant: transactionInput.shape.merchant.optional(),
    categoryId: id.nullable().optional(),
    date: dateString.optional(),
    notes: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .transform((value) => (value === "" ? null : value)),
    reviewed: z.boolean().optional(),
  })
  .refine(
    (v) => v.merchant !== undefined || v.categoryId !== undefined || v.date !== undefined || v.notes !== undefined || v.reviewed !== undefined,
    { message: "Choose at least one change", path: ["ids"] },
  );

/** Categories this merchant's transactions use (case-insensitive), for the "Recommended" group. */
export const transactionCategoryUsageInput = z.object({ merchant: z.string().trim().max(120).default("") });

export const transactionBulkCategoryInput =transactionBulkIdsInput.extend({ categoryId: id.nullable() });

export const MAX_IMPORT_ROWS = 1000;

export const importRowInput = transactionInput.pick({ date: true, amountCents: true, merchant: true, notes: true });

export const transactionPreviewImportInput = z.object({
  accountId: id,
  rows: z.array(importRowInput).min(1).max(MAX_IMPORT_ROWS),
});

export const transactionImportInput = transactionPreviewImportInput.extend({
  skipDuplicates: z.boolean().default(true),
});

export const categoryInput = z.object({
  groupId: id,
  name: z.string().trim().min(1, "Enter a name").max(60),
});

export const ruleInput = z
  .object({
    merchantMatch: z.enum(RULE_MATCH_TYPES),
    merchantValue: z.string().trim().min(1, "Enter text to match").max(120),
    direction: z.enum(RULE_DIRECTIONS).nullable(),
    /** Absolute amounts; null means no limit. */
    minAmountCents: cents.min(0).nullable(),
    maxAmountCents: cents.min(0).nullable(),
    categoryId: id,
  })
  .refine((v) => v.minAmountCents === null || v.maxAmountCents === null || v.minAmountCents <= v.maxAmountCents, {
    message: "Minimum can't be above the maximum",
    path: ["maxAmountCents"],
  });
export type RuleInput = z.infer<typeof ruleInput>;

export const ruleUpdateInput = z.object({ id }).and(ruleInput);

/** Rule ids in the new priority order. Must contain every rule the user has. */
export const ruleReorderInput = z.object({ ids: z.array(id).max(500) });

export const transferInput = z
  .object({
    fromAccountId: id,
    toAccountId: id,
    date: dateString,
    /** Always positive: the amount that moves from one account to the other. */
    amountCents: cents.min(1, "Enter an amount greater than zero"),
    notes: optionalText(500),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, {
    message: "Choose two different accounts",
    path: ["toAccountId"],
  });
export type TransferInput = z.infer<typeof transferInput>;

/** Accounts can't change after creation; delete the transfer and make a new one. */
export const transferUpdateInput = z.object({
  transferId: id,
  date: dateString,
  amountCents: cents.min(1, "Enter an amount greater than zero"),
  notes: optionalText(500),
});

export const splitPartInput = z.object({
  categoryId: id.nullable(),
  /** Signed like the parent: negative for money out. */
  amountCents: cents.refine((value) => value !== 0, "Split amounts can't be zero"),
  notes: optionalText(200),
});

/** An empty list removes the split. Otherwise 2+ parts that sum to the transaction amount (checked server-side). */
export const transactionSplitsInput = z.object({
  transactionId: id,
  parts: z.array(splitPartInput).max(MAX_SPLITS),
});

export const monthString = z.string().refine(isValidMonthString, "Enter a valid month");

export const budgetMonthInput = z.object({ month: monthString });

/** Sets the budget for a category from `month` onward (until a later month changes it). */
export const budgetSetInput = z.object({
  categoryId: id,
  month: monthString,
  amountCents: cents.min(0, "Budget can't be negative"),
  rollover: z.boolean(),
  /** Omitted: the household's default (all future months unless changed in Budget Settings). */
  scope: z.enum(BUDGET_SCOPES).optional(),
});

export const budgetSettingsInput = z.object({
  system: z.enum(BUDGET_SYSTEMS),
  defaultScope: z.enum(BUDGET_SCOPES),
});

/** The flexible number of a flex budget, from `month` onward (or that month only). */
export const flexBudgetSetInput = z.object({
  month: monthString,
  amountCents: cents.min(0, "Budget can't be negative"),
  rollover: z.boolean(),
  scope: z.enum(BUDGET_SCOPES).optional(),
});

export const flexBucketInput = z.object({ categoryId: id, bucket: z.enum(FLEX_BUCKETS) });

/** Overwrites budgets from `month` on with the household's recent averages, or clears every budget value. */
export const budgetRecalculateInput = z.object({ month: monthString });

/** The walkthrough's result, saved in one go: amounts per category plus the flexible number and the chosen system. */
export const budgetApplyInput = z.object({
  month: monthString,
  system: z.enum(BUDGET_SYSTEMS),
  categories: z.array(z.object({ categoryId: id, amountCents: cents.min(0) })).max(500),
  /** Flex budgets only. */
  flexibleCents: cents.min(0).optional(),
  buckets: z.array(flexBucketInput).max(500).optional(),
});

/** Year and Decade views of the Budget page. */
export const budgetPeriodInput = z.object({ view: z.enum(["year", "decade"]), month: monthString });

/** Removes the change made in `month`, so the category falls back to the earlier budget. */
export const budgetClearInput = z.object({ categoryId: id, month: monthString });

/** Ids of the accounts to include; omitted or empty means all of them. Only accounts the caller can see count. */
const accountIdFilter = z.array(id).max(500).optional();

export const netWorthPerformanceInput = z.object({ range: z.enum(NET_WORTH_CHART_RANGE_IDS), accountIds: accountIdFilter });
export const netWorthBreakdownInput = z.object({ period: z.enum(BREAKDOWN_PERIOD_IDS), accountIds: accountIdFilter });

/** An inclusive range of months for reports: `from` <= `to`, at most MAX_REPORT_MONTHS long. */
export const reportRangeInput = z
  .object({ from: monthString, to: monthString })
  .refine((v) => v.from <= v.to, { message: "Start month must be on or before the end month", path: ["to"] })
  .refine((v) => monthsBetween(v.from, v.to) < MAX_REPORT_MONTHS, {
    message: `Reports can cover at most ${MAX_REPORT_MONTHS} months`,
    path: ["to"],
  });

/**
 * A recurring bill, subscription or paycheck entered by hand (or edited). The amount is typed without a sign: the kind
 * decides whether it is money out (expense) or in (income).
 */
export const recurringInput = z.object({
  merchant: z
    .string()
    .trim()
    .min(1, "Enter a name")
    .max(120)
    .refine((value) => merchantKey(value) !== "", "Enter a name with some letters"),
  kind: z.enum(RECURRING_KINDS),
  frequency: z.enum(RECURRING_FREQUENCIES),
  amountCents: cents.min(1, "Amount must be more than zero"),
  /** When the next one is expected. */
  nextDate: dateString,
  accountId: id.nullable(),
  categoryId: id.nullable(),
  /** A bill whose amount varies (utilities): the amount is treated as an average. */
  variable: z.boolean(),
});
export type RecurringInput = z.infer<typeof recurringInput>;

export const recurringUpdateInput = recurringInput.extend({ id });

/** An account counting toward a goal, and how much of it (basis points: 10000 is the whole balance). */
export const goalLinkInput = z.object({ accountId: id, shareBps: z.number().int().min(1).max(10_000) });

/** A savings goal. `links` replaces the goal's linked accounts as a whole when updating. */
export const goalInput = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(80),
    targetCents: cents.min(1, "Target must be more than zero").nullable(),
    targetDate: dateString.nullable(),
    /** What to set aside each month. Null means "whatever is needed to hit the date". */
    plannedMonthlyCents: cents.min(0, "Can't be negative").nullable(),
    /** Money saved that isn't in a linked account. */
    manualCents: cents.min(0, "Can't be negative"),
    links: z.array(goalLinkInput).max(20),
  })
  .refine((v) => v.targetCents !== null || v.targetDate === null, { message: "Set a target amount before choosing a date", path: ["targetDate"] })
  .refine((v) => new Set(v.links.map((link) => link.accountId)).size === v.links.length, {
    message: "Each account can be linked once",
    path: ["links"],
  });
export type GoalInput = z.infer<typeof goalInput>;

export const goalUpdateInput = goalInput.and(z.object({ id }));

export const goalListInput = z.object({ includeArchived: z.boolean().default(false) }).optional();

export const goalAllocationInput = z.object({
  goalId: id,
  accountId: id,
  amountCents: cents.refine((value) => value !== 0, "Enter an amount"),
  date: dateString,
  note: z.string().trim().max(240).default(""),
});

export const debtSettingsInput = z.object({ accountId: id, aprBps: z.number().int().min(0).max(100_000), paymentCents: cents.min(0), included: z.boolean() });

export const recurringListInput = z.object({ includeDismissed: z.boolean().default(false) }).optional();
export const recurringMonthInput = z.object({ month: monthString });
/** "Mark as paid" or "Skip" for one date of an item; `paidOn` and `amountCents` (unsigned) only matter for paid. */
export const recurringMarkInput = z.object({
  id,
  date: dateString,
  kind: z.enum(["paid", "skipped"]),
  paidOn: dateString.nullish(),
  amountCents: cents.min(1, "Amount must be more than zero").nullish(),
});
export const recurringClearInput = z.object({ id, date: dateString });
/** At least 3 characters, like the "Search for a merchant" box. */
export const recurringMerchantSearchInput = z.object({ query: z.string().trim().min(3, "Enter 3 characters or more").max(60) });

/** The whole dashboard layout, saved as one: every widget exactly once, in the order to show them. */
export const dashboardLayoutInput = z.object({
  layout: z
    .array(z.object({ id: z.enum(DASHBOARD_WIDGET_IDS), enabled: z.boolean() }))
    .length(DASHBOARD_WIDGET_IDS.length)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length, "List each widget once"),
});
export type DashboardLayoutInput = z.infer<typeof dashboardLayoutInput>;

export const netWorthTrendInput = z.object({ range: z.enum(NET_WORTH_RANGES.map((item) => item.id) as ["1m", "3m", "6m", "1y"]) });
