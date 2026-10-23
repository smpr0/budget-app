import { randomUUID } from "node:crypto";

import { index, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";

// A household is the unit that owns shared data (accounts, transactions, categories, budgets, goals...). Every user
// belongs to exactly one, created at sign-up; a couple shares one by joining the same household. Shared tables carry
// `household_id` (what queries filter on) next to `user_id` (who created the row).

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID());

export const HOUSEHOLD_ROLES = ["owner", "member"] as const;
export const householdRoleEnum = pgEnum("household_role", HOUSEHOLD_ROLES);

export const households = pgTable("households", {
  id: id(),
  name: text("name").notNull(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** `user_id` is unique: a person is in one household at a time. */
export const householdMembers = pgTable(
  "household_members",
  {
    id: id(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    role: householdRoleEnum("role").notNull().default("member"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("household_members_household_idx").on(table.householdId)],
);

/** An invite link. Only a hash of the token is stored, so a database leak can't be used to join. */
export const householdInvites = pgTable(
  "household_invites",
  {
    id: id(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("household_invites_household_idx").on(table.householdId)],
);

/** The `household_id` column of every shared table: which household owns the row. */
export const householdId = () =>
  text("household_id")
    .notNull()
    .references(() => households.id, { onDelete: "cascade" });
