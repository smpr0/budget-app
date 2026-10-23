import { randomUUID } from "node:crypto";

import {
  GOAL_STATUSES,
  GOAL_TYPES,
  RECURRING_FREQUENCIES,
  RECURRING_KINDS,
  RECURRING_SOURCES,
  RECURRING_STATUSES,
} from "@budget/core";
import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, integer, pgEnum, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { accounts, categories } from "./finance";
import { householdId } from "./households";

// Planning: recurring bills and income, and savings goals. Amounts are integer cents; every row has household_id (what
// queries filter on) and user_id (who created it).

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID());

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const recurringFrequencyEnum = pgEnum("recurring_frequency", RECURRING_FREQUENCIES);
export const recurringKindEnum = pgEnum("recurring_kind", RECURRING_KINDS);
export const recurringStatusEnum = pgEnum("recurring_status", RECURRING_STATUSES);
export const recurringSourceEnum = pgEnum("recurring_source", RECURRING_SOURCES);
export const goalTypeEnum = pgEnum("goal_type", GOAL_TYPES);
export const goalStatusEnum = pgEnum("goal_status", GOAL_STATUSES);

/**
 * A bill, subscription or paycheck that repeats. Detected ones start as "suggested" until the person confirms or
 * dismisses them; a dismissed row stays so the same merchant is never suggested again. `merchant_key` is the
 * normalised merchant (see `merchantKey` in core). `expected_amount_cents` is signed like transactions.
 */
export const recurringItems = pgTable(
  "recurring_items",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    merchantKey: text("merchant_key").notNull(),
    /** What to show. The person can rename it (for example an "Apple" charge). */
    merchant: text("merchant").notNull(),
    kind: recurringKindEnum("kind").notNull(),
    frequency: recurringFrequencyEnum("frequency").notNull(),
    expectedAmountCents: bigint("expected_amount_cents", { mode: "number" }).notNull(),
    /** A bill whose amount varies (utilities): the expected amount is an average and price changes aren't flagged. */
    variable: boolean("variable").notNull().default(false),
    /** The most recent payment seen, if any. */
    lastDate: date("last_date", { mode: "string" }),
    nextDate: date("next_date", { mode: "string" }).notNull(),
    /** No month shows an occurrence before this date: the oldest payment recognised, or the first date typed by hand. */
    startDate: date("start_date", { mode: "string" }),
    accountId: text("account_id").references(() => accounts.id, { onDelete: "set null" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
    status: recurringStatusEnum("status").notNull().default("suggested"),
    source: recurringSourceEnum("source").notNull().default("detected"),
    /** Set when a confirmed item's price changed: what it used to be, until the person acknowledges it. */
    previousAmountCents: bigint("previous_amount_cents", { mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    unique("recurring_items_household_merchant_kind_unique").on(table.householdId, table.merchantKey, table.kind),
    index("recurring_items_household_idx").on(table.householdId, table.status),
    check("recurring_items_amount_sign", sql`(${table.kind} = 'expense' and ${table.expectedAmountCents} < 0) or (${table.kind} = 'income' and ${table.expectedAmountCents} > 0)`),
  ],
);

/**
 * What a person said about one date of a recurring item: marked paid (when, and how much) or skipped. Month views read
 * these before looking at transactions; scans never touch them. One row per item and date.
 */
export const recurringOverrides = pgTable(
  "recurring_overrides",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    itemId: text("item_id")
      .notNull()
      .references(() => recurringItems.id, { onDelete: "cascade" }),
    /** The occurrence this is about (a date the item falls on). */
    date: date("date", { mode: "string" }).notNull(),
    kind: text("kind", { enum: ["paid", "skipped"] }).notNull(),
    /** For "paid": when it was paid, and the signed amount. */
    paidOn: date("paid_on", { mode: "string" }),
    amountCents: bigint("amount_cents", { mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("recurring_overrides_item_date_unique").on(table.itemId, table.date),
    index("recurring_overrides_household_idx").on(table.householdId, table.date),
  ],
);

/**
 * A savings goal. Progress is `manual_cents` plus the linked accounts' shares (see `goal_accounts`). Completed and
 * archived goals stay in history.
 */
export const goals = pgTable(
  "goals",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    name: text("name").notNull(),
    type: goalTypeEnum("type").notNull().default("savings"),
    targetCents: bigint("target_cents", { mode: "number" }),
    targetDate: date("target_date", { mode: "string" }),
    /** What the person plans to set aside each month. Null means "whatever is needed to hit the date". */
    plannedMonthlyCents: bigint("planned_monthly_cents", { mode: "number" }),
    /** Money saved that isn't in a linked account. Also takes over a deleted account's share. */
    manualCents: bigint("manual_cents", { mode: "number" }).notNull().default(0),
    status: goalStatusEnum("status").notNull().default("active"),
    completedOn: date("completed_on", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("goals_household_idx").on(table.householdId, table.status),
    check("goals_target_positive", sql`${table.targetCents} > 0`),
    check("goals_planned_not_negative", sql`${table.plannedMonthlyCents} is null or ${table.plannedMonthlyCents} >= 0`),
    check("goals_manual_not_negative", sql`${table.manualCents} >= 0`),
  ],
);

/**
 * Which part of an account counts toward a goal. `share_bps` is in basis points (10000 is the whole balance). The
 * shares one account has across all goals must add up to 10000 or less; the API enforces that.
 */
export const goalAccounts = pgTable(
  "goal_accounts",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    goalId: text("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    shareBps: integer("share_bps").notNull(),
  },
  (table) => [
    unique("goal_accounts_goal_account_unique").on(table.goalId, table.accountId),
    index("goal_accounts_account_idx").on(table.accountId),
    check("goal_accounts_share_range", sql`${table.shareBps} between 1 and 10000`),
  ],
);

/** Dated dollar assignments. Negative amounts return funds to the same account. */
export const goalAllocations = pgTable("goal_allocations", {
  id: id(),
  userId: userId(),
  householdId: householdId(),
  goalId: text("goal_id").notNull().references(() => goals.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  date: date("date", { mode: "string" }).notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("goal_allocations_household_idx").on(table.householdId, table.accountId),
  check("goal_allocations_nonzero", sql`${table.amountCents} <> 0`),
]);

export const debtSettings = pgTable("debt_settings", {
  id: id(), userId: userId(), householdId: householdId(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  aprBps: integer("apr_bps").notNull().default(0),
  paymentCents: bigint("payment_cents", { mode: "number" }).notNull().default(0),
  included: boolean("included").notNull().default(true),
}, (table) => [unique("debt_settings_account_unique").on(table.accountId), check("debt_settings_positive", sql`${table.aprBps} >= 0 and ${table.paymentCents} >= 0`)]);
