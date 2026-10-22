import { randomUUID } from "node:crypto";

import { PLAID_ITEM_STATUSES } from "@budget/core";
import { index, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";

export const plaidItemStatusEnum = pgEnum("plaid_item_status", PLAID_ITEM_STATUSES);

/**
 * One bank connection made through Plaid (a login at one institution; it can hold several accounts). The access
 * token is encrypted before it is stored and must never be sent to a client or logged. `cursor` is where the last
 * transaction sync stopped.
 */
export const plaidItems = pgTable(
  "plaid_items",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    plaidItemId: text("plaid_item_id").notNull().unique(),
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    institutionName: text("institution_name"),
    cursor: text("cursor"),
    status: plaidItemStatusEnum("status").notNull().default("ok"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("plaid_items_user_idx").on(table.userId)],
);
