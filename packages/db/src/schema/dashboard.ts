import { randomUUID } from "node:crypto";

import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * Which widgets a person shows on their dashboard and in what order, one row per person (not per household: two
 * people sharing a household can arrange their own dashboards). `layout` is a list of `{ id, enabled }` and is always
 * read through `mergeDashboardLayout` in core, so a widget added later or an old value never breaks the page.
 */
export const dashboardLayouts = pgTable("dashboard_layouts", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  layout: jsonb("layout").$type<{ id: string; enabled: boolean }[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
