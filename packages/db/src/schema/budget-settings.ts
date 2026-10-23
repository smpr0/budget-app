import { randomUUID } from "node:crypto";

import { BUDGET_SCOPES, BUDGET_SYSTEMS, FLEX_BUCKETS } from "@budget/core";
import { bigint, boolean, date, index, pgEnum, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { categories } from "./finance";
import { householdId } from "./households";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID());

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const budgetSystemEnum = pgEnum("budget_system", BUDGET_SYSTEMS);
export const budgetScopeEnum = pgEnum("budget_scope", BUDGET_SCOPES);
export const flexBucketEnum = pgEnum("flex_bucket", FLEX_BUCKETS);

/** How a household budgets (one row per household; no row means the category budget with "all future months"). */
export const budgetSettings = pgTable(
  "budget_settings",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    system: budgetSystemEnum("system").notNull().default("category"),
    /** What a budget edit applies to unless the person picks otherwise for that edit. */
    defaultScope: budgetScopeEnum("default_scope").notNull().default("future"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique("budget_settings_household_unique").on(table.householdId)],
);

/** The bucket a category belongs to in a flex budget. Categories without a row use `defaultFlexBucket` in core. */
export const categoryFlexBuckets = pgTable(
  "category_flex_buckets",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    bucket: flexBucketEnum("bucket").notNull(),
  },
  (table) => [unique("category_flex_buckets_household_category_unique").on(table.householdId, table.categoryId)],
);

/** The one flexible number of a flex budget. Like category budgets, a row stays in effect until a later row replaces it. */
export const flexBudgets = pgTable(
  "flex_budgets",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    month: date("month", { mode: "string" }).notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    rollover: boolean("rollover").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique("flex_budgets_household_month_unique").on(table.householdId, table.month), index("flex_budgets_household_idx").on(table.householdId)],
);
