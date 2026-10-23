import { DEFAULT_CATEGORY_GROUPS } from "@budget/core";
import { eq } from "drizzle-orm";

import type { Database } from "./client";
import type { Scope } from "./household";
import { categories, categoryGroups } from "./schema";

/**
 * Creates the default category groups and categories for a household. Safe to call
 * repeatedly and concurrently: every insert skips rows that already exist.
 */
export async function seedDefaultCategories(db: Database, scope: Scope) {
  const { userId, householdId } = scope;
  await db
    .insert(categoryGroups)
    .values(
      DEFAULT_CATEGORY_GROUPS.map((group, index) => ({
        userId,
        householdId,
        name: group.name,
        kind: group.kind,
        sortOrder: index,
      })),
    )
    .onConflictDoNothing();

  const groups = await db.select().from(categoryGroups).where(eq(categoryGroups.householdId, householdId));
  const groupIdByName = new Map(groups.map((group) => [group.name, group.id]));

  const rows = DEFAULT_CATEGORY_GROUPS.flatMap((group) => {
    const groupId = groupIdByName.get(group.name);
    return groupId ? group.categories.map((name) => ({ userId, householdId, groupId, name })) : [];
  });

  if (rows.length > 0) await db.insert(categories).values(rows).onConflictDoNothing();
}

export async function hasCategories(db: Database, householdId: string) {
  const [row] = await db
    .select({ id: categoryGroups.id })
    .from(categoryGroups)
    .where(eq(categoryGroups.householdId, householdId))
    .limit(1);
  return Boolean(row);
}
