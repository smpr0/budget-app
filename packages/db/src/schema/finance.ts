import { randomUUID } from "node:crypto";

import { ACCOUNT_TYPES, CATEGORY_KINDS, RULE_DIRECTIONS, RULE_MATCH_TYPES } from "@budget/core";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { plaidItems } from "./banking";
import { householdId } from "./households";

// Money columns are integer cents (bigint, mode "number": safe up to ~90 trillion cents).
// Every row has household_id (what queries filter on: who owns the data) and user_id (who created it).

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID());

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const accountTypeEnum = pgEnum("account_type", ACCOUNT_TYPES);
export const categoryKindEnum = pgEnum("category_kind", CATEGORY_KINDS);
export const ruleMatchTypeEnum = pgEnum("rule_match_type", RULE_MATCH_TYPES);
export const ruleDirectionEnum = pgEnum("rule_direction", RULE_DIRECTIONS);

export const categoryGroups = pgTable(
  "category_groups",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    name: text("name").notNull(),
    kind: categoryKindEnum("kind").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique("category_groups_household_name_unique").on(table.householdId, table.name)],
);

export const categories = pgTable(
  "categories",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    groupId: text("group_id")
      .notNull()
      .references(() => categoryGroups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("categories_household_name_unique").on(table.householdId, table.name),
    index("categories_group_idx").on(table.groupId),
  ],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    name: text("name").notNull(),
    type: accountTypeEnum("type").notNull(),
    institution: text("institution"),
    currency: text("currency").notNull().default("USD"),
    /** Balance before the first transaction. Liabilities are negative. */
    openingBalanceCents: bigint("opening_balance_cents", { mode: "number" }).notNull().default(0),
    /** Credit cards only: the most the card allows, in cents, so utilization can be shown. Null when not set. */
    creditLimitCents: bigint("credit_limit_cents", { mode: "number" }),
    /** Set for accounts that arrive through a bank connection; null for accounts the user typed in. */
    plaidItemId: text("plaid_item_id").references(() => plaidItems.id, { onDelete: "set null" }),
    plaidAccountId: text("plaid_account_id").unique(),
    /** Last four digits of the account number, as the bank reports them. */
    mask: text("mask"),
    /** Hidden from the other members of the household: only the person who owns the account (`user_id`) sees it. */
    isPrivate: boolean("is_private").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("accounts_household_idx").on(table.householdId), index("accounts_plaid_item_idx").on(table.plaidItemId)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
    /** Calendar date, "YYYY-MM-DD". */
    date: date("date", { mode: "string" }).notNull(),
    /** Negative is money out, positive is money in. */
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    merchant: text("merchant").notNull(),
    notes: text("notes"),
    /** Both legs of a transfer between accounts share this id; null for ordinary transactions. */
    transferId: text("transfer_id"),
    /** The bank's id for this transaction; null for ones the user typed in or imported from CSV. */
    plaidTransactionId: text("plaid_transaction_id"),
    /** Who last changed it (the creator at first). Cleared if that person leaves the app. */
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    /** When someone marked it reviewed; null means "needs review". Typed-in transactions start reviewed, imported and bank ones don't. */
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    unique("transactions_user_plaid_transaction_unique").on(table.userId, table.plaidTransactionId),
    index("transactions_household_date_idx").on(table.householdId, table.date),
    index("transactions_account_idx").on(table.accountId),
    index("transactions_category_idx").on(table.categoryId),
    index("transactions_transfer_idx").on(table.transferId),
  ],
);

/** Auto-categorization rules. Lower `sortOrder` runs first; the first match wins. Deleting the category deletes its rules. */
export const rules = pgTable(
  "rules",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    merchantMatch: ruleMatchTypeEnum("merchant_match").notNull(),
    merchantValue: text("merchant_value").notNull(),
    direction: ruleDirectionEnum("direction"),
    minAmountCents: bigint("min_amount_cents", { mode: "number" }),
    maxAmountCents: bigint("max_amount_cents", { mode: "number" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("rules_household_idx").on(table.householdId, table.sortOrder)],
);

/**
 * Splits one transaction across categories. The parent keeps the full amount (so balances don't change);
 * split amounts share the parent's sign and sum to it exactly. Deleting a category leaves its split uncategorized.
 */
export const transactionSplits = pgTable(
  "transaction_splits",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    notes: text("notes"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    index("transaction_splits_transaction_idx").on(table.transactionId),
    index("transaction_splits_category_idx").on(table.categoryId),
  ],
);

/**
 * A monthly budget for an expense category, in effect from `month` (the first day, "YYYY-MM-01") until a later row
 * for the same category replaces it. With `rollover`, unspent (or overspent) money carries into the next month.
 */
export const budgets = pgTable(
  "budgets",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    month: date("month", { mode: "string" }).notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    rollover: boolean("rollover").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("budgets_household_category_month_unique").on(table.householdId, table.categoryId, table.month),
    index("budgets_household_idx").on(table.householdId),
  ],
);
