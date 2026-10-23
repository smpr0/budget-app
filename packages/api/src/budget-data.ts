import {
  addMonths,
  buildBudgetPlan,
  defaultFlexBucket,
  MAX_ROLLOVER_MONTHS,
  monthEndDate,
  monthOf,
  type BudgetEntry,
  type BudgetScope,
  type BudgetSystem,
  type FlexBucket,
  type PlanCategoryInput,
} from "@budget/core";
import { asc, budgetSettings, budgets, categories, categoryFlexBuckets, categoryGroups, eq, flexBudgets, hasCategories, seedDefaultCategories, type Database, type Scope } from "@budget/db";

import { categoryMonthlyTotals } from "./queries";

/** Budgets are stored against the first day of their month. */
export const monthStart = (month: string) => `${month}-01`;

export type BudgetSettingsValues = { system: BudgetSystem; defaultScope: BudgetScope };

/** No row yet means the household still budgets the way it did before flex budgets existed. */
export async function loadBudgetSettings(db: Database, householdId: string): Promise<BudgetSettingsValues> {
  const [row] = await db.select().from(budgetSettings).where(eq(budgetSettings.householdId, householdId));
  return { system: row?.system ?? "category", defaultScope: row?.defaultScope ?? "future" };
}

export type BudgetCategoryMeta = {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  kind: "income" | "expense";
  groupOrder: number;
  bucket: FlexBucket;
};

export type BudgetData = {
  settings: BudgetSettingsValues;
  /** Income and expense categories, in display order. */
  categories: BudgetCategoryMeta[];
  entries: Map<string, BudgetEntry[]>;
  flexEntries: BudgetEntry[];
  /** Per category, positive money (income earned, or money spent), by month. */
  actualByCategory: Map<string, Record<string, number>>;
  /** Spending with no category, by month. */
  uncategorizedByMonth: Record<string, number>;
  planInputs: PlanCategoryInput[];
};

/**
 * Loads everything a budget calculation needs for the household: categories with their flex buckets, every budget
 * row, and spending per category and month between `range.from` and `range.to` (split parts under their own category,
 * transfers and other members' private accounts left out).
 */
export async function loadBudgetData(db: Database, scope: Scope, range: { from: string; to: string }): Promise<BudgetData> {
  const { householdId } = scope;
  if (!(await hasCategories(db, householdId))) await seedDefaultCategories(db, scope);

  const [settings, categoryRows, bucketRows, budgetRows, flexRows, totals] = await Promise.all([
    loadBudgetSettings(db, householdId),
    db
      .select({
        id: categories.id,
        name: categories.name,
        groupId: categoryGroups.id,
        groupName: categoryGroups.name,
        kind: categoryGroups.kind,
        groupOrder: categoryGroups.sortOrder,
      })
      .from(categories)
      .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(eq(categories.householdId, householdId))
      .orderBy(asc(categoryGroups.sortOrder), asc(categoryGroups.name), asc(categories.name)),
    db.select().from(categoryFlexBuckets).where(eq(categoryFlexBuckets.householdId, householdId)),
    db.select().from(budgets).where(eq(budgets.householdId, householdId)),
    db.select().from(flexBudgets).where(eq(flexBudgets.householdId, householdId)),
    categoryMonthlyTotals(db, scope, range),
  ]);

  const bucketOf = new Map(bucketRows.map((row) => [row.categoryId, row.bucket]));
  const metas: BudgetCategoryMeta[] = [];
  for (const row of categoryRows) {
    if (row.kind !== "income" && row.kind !== "expense") continue;
    metas.push({ ...row, kind: row.kind, bucket: bucketOf.get(row.id) ?? defaultFlexBucket(row.name) });
  }

  const entries = new Map<string, BudgetEntry[]>();
  for (const row of budgetRows) {
    const list = entries.get(row.categoryId) ?? [];
    list.push({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover });
    entries.set(row.categoryId, list);
  }
  const flexEntries = flexRows.map((row) => ({ month: monthOf(row.month), amountCents: row.amountCents, rollover: row.rollover }));

  const kindOf = new Map(metas.map((meta) => [meta.id, meta.kind]));
  const actualByCategory = new Map<string, Record<string, number>>();
  const uncategorizedByMonth: Record<string, number> = {};
  for (const row of totals) {
    if (row.categoryId === null) {
      uncategorizedByMonth[row.month] = (uncategorizedByMonth[row.month] ?? 0) - row.totalCents;
      continue;
    }
    const kind = kindOf.get(row.categoryId);
    if (!kind) continue; // a transfer category
    const months = actualByCategory.get(row.categoryId) ?? {};
    // Income is positive money in; expenses are money out, shown as a positive amount.
    months[row.month] = (months[row.month] ?? 0) + (kind === "income" ? row.totalCents : -row.totalCents);
    actualByCategory.set(row.categoryId, months);
  }

  const planInputs: PlanCategoryInput[] = metas.map((meta) => ({
    categoryId: meta.id,
    groupId: meta.groupId,
    kind: meta.kind,
    bucket: meta.bucket,
    entries: entries.get(meta.id) ?? [],
    actualByMonth: actualByCategory.get(meta.id) ?? {},
  }));

  return { settings, categories: metas, entries, flexEntries, actualByCategory, uncategorizedByMonth, planInputs };
}

/** The range of spending a month's rollover needs: from MAX_ROLLOVER_MONTHS earlier to the end of the month. */
export const rolloverRange = (month: string) => ({ from: monthStart(addMonths(month, -MAX_ROLLOVER_MONTHS)), to: monthEndDate(month) });

/** The plan for one month from loaded data. */
export function planFor(data: BudgetData, month: string) {
  return buildBudgetPlan({
    month,
    system: data.settings.system,
    categories: data.planInputs,
    flexEntries: data.flexEntries,
    uncategorizedSpentCents: data.uncategorizedByMonth[month] ?? 0,
  });
}
