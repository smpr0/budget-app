import { randomUUID } from "node:crypto";

import { index, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * The kinds of device a person has signed in from ("Chrome on Windows", "Phone app (iOS)"), by the label
 * `describeDevice` gives, so a browser update doesn't look like a new device. A sign-in from a label not seen before
 * sends the "new sign-in" email (the very first device doesn't). Only the label is kept, not the user agent or the IP.
 */
export const knownDevices = pgTable(
  "known_devices",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique("known_devices_user_label_unique").on(table.userId, table.label), index("known_devices_user_idx").on(table.userId)],
);