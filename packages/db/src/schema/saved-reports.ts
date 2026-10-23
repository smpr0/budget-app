import { randomUUID } from "node:crypto";

import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * A report a person saved on the Reports page: a name and everything needed to reopen it exactly (tab, date range or
 * relative preset, filters, chart type, grouping, period). Per person, not per household: two people sharing a
 * household keep their own lists. `config` is always read through the `savedReportConfig` schema in validators.
 */
export const savedReports = pgTable(
  "saved_reports",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    config: jsonb("config").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("saved_reports_user_idx").on(table.userId)],
);
