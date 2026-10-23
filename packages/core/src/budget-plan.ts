import { addMonths, budgetProgress, entryInEffect, type BudgetEntry, type BudgetProgress, type MonthString } from "./budgets";
import type { Cents } from "./money";

/** How a household budgets: one amount per category, or three buckets with one number for the flexible spending. */
export const BUDGET_SYSTEMS = ["flex", "category"] as const;
export type BudgetSystem = (typeof BUDGET_SYSTEMS)[number];

/** Whether a budget edit changes this month only or this month and every later one (until changed again). */
export const BUDGET_SCOPES = ["this_month", "future"] as const;
export type BudgetScope = (typeof BUDGET_SCOPES)[number];

export const FLEX_BUCKETS = ["fixed", "non_monthly", "flexible"] as const;
export type FlexBucket = (typeof FLEX_BUCKETS)[number];

export const FLEX_BUCKET_LABELS: Record<FlexBucket, string> = { fixed: "Fixed", non_monthly: "Non-Monthly", flexible: "Flexible" };

/** Recalculated and suggested amounts are rounded to the nearest $5. */
export const SUGGESTION_STEP_CENTS = 500;
/** Suggestions average this many full months before the month being planned. */
export const SUGGESTION_MONTHS = 3;

const FIXED_NAME = /\b(rent|mortgage|loan|insurance|phone|internet|cable|utilit\w*|subscription\w*|childcare|tuition|hoa|car payment|auto payment|fees?)\b/i;
const NON_MONTHLY_NAME =
  /\b(travel|vacation|gift\w*|donation\w*|charit\w*|holiday\w*|annual|tax\w*|home maintenance|home improvement|auto maintenance|furniture|medical|dental)\b/i;

/** The bucket a category starts in before the person moves it: bills that repeat are fixed, irregular big costs are non-monthly. */
export function defaultFlexBucket(categoryName: string): FlexBucket {
  if (FIXED_NAME.test(categoryName)) return "fixed";
  if (NON_MONTHLY_NAME.test(categoryName)) return "non_monthly";
  return "flexible";
}

/** The planned amount in effect for a month, ignoring rollover. */
export function plannedInMonth(entries: readonly BudgetEntry[], month: MonthString): Cents {
  return entryInEffect(entries, month)?.amountCents ?? 0;
}

export type BudgetWrite = { month: MonthString; amountCents: Cents; rollover: boolean };

/**
 * The rows to write when a budget is edited. "Future" is one row for `month` (it stays in effect until a later row
 * replaces it). "This month only" writes that row plus one for the next month that restores what was in effect
 * before the edit, unless the next month already has its own row or the old value already equals the new one.
 */
export function budgetWrites(
  entries: readonly BudgetEntry[],
  month: MonthString,
  amountCents: Cents,
  rollover: boolean,
  scope: BudgetScope,
): BudgetWrite[] {
  const writes: BudgetWrite[] = [{ month, amountCents, rollover }];
  if (scope === "future") return writes;
  const next = addMonths(month, 1);
  if (entries.some((entry) => entry.month === next)) return writes;
  const before = entryInEffect(entries, month);
  if (before && before.amountCents === amountCents && before.rollover === rollover) return writes;
  writes.push({ month: next, amountCents: before?.amountCents ?? 0, rollover: before?.rollover ?? false });
  return writes;
}

export type PlanCategoryInput = {
  categoryId: string;
  groupId: string;
  kind: "income" | "expense";
  bucket: FlexBucket;
  entries: readonly BudgetEntry[];
  /** Money in (income) or out (expenses) per month as a positive number; a refund makes spending smaller. */
  actualByMonth: Readonly<Record<MonthString, Cents>>;
};

export type PlanInput = {
  month: MonthString;
  system: BudgetSystem;
  categories: readonly PlanCategoryInput[];
  /** The flexible number's own history (flex budgets only). */
  flexEntries: readonly BudgetEntry[];
  /** Expense money out with no category this month. */
  uncategorizedSpentCents?: Cents;
};

export type PlanRow = {
  categoryId: string;
  groupId: string;
  kind: "income" | "expense";
  bucket: FlexBucket;
  /** True when a flexible category is paid out of the one flexible number (flex budgets): it has no amount of its own. */
  inFlexible: boolean;
  /** True when the category has a budget in effect (or is covered by the flexible number). */
  budgeted: boolean;
  plannedCents: Cents;
  carryCents: Cents;
  /** planned + carry */
  availableCents: Cents;
  actualCents: Cents;
  /** available − actual for expenses (negative = over); what is still to come in for income (never below zero). */
  remainingCents: Cents;
  rollover: boolean;
  setThisMonth: boolean;
  progress: BudgetProgress | null;
};

export type Totals = { plannedCents: Cents; availableCents: Cents; actualCents: Cents; remainingCents: Cents };

export type FlexSummary = {
  budgeted: boolean;
  plannedCents: Cents;
  carryCents: Cents;
  availableCents: Cents;
  actualCents: Cents;
  /** available − actual: what is left of the flexible number (negative = over). */
  remainingCents: Cents;
  rollover: boolean;
  setThisMonth: boolean;
  progress: BudgetProgress | null;
};

export type BudgetPlan = {
  month: MonthString;
  system: BudgetSystem;
  rows: PlanRow[];
  flex: FlexSummary;
  /** Totals per category group id. In flex budgets a group only counts the categories that are budgeted on their own. */
  groups: Record<string, Totals & { flexibleActualCents: Cents }>;
  /** Fixed, Non-Monthly and Flexible (flex budgets). */
  buckets: Record<FlexBucket, Totals>;
  income: Totals;
  expenses: Totals;
  /** Planned income minus planned expenses. */
  leftToBudgetCents: Cents;
  /** What the older "budgeted / spent" summary uses: only budgeted spending counts against budgets. */
  budgetedCents: Cents;
  budgetedSpentCents: Cents;
  unbudgetedSpentCents: Cents;
};

const zeroTotals = (): Totals => ({ plannedCents: 0, availableCents: 0, actualCents: 0, remainingCents: 0 });

/** Everything the Budget page shows for one month, from plain numbers. See the field docs on `BudgetPlan`. */
export function buildBudgetPlan(input: PlanInput): BudgetPlan {
  const { month, system } = input;
  const flexMode = system === "flex";

  // The flexible number is spent by every flexible expense category together.
  const flexActualByMonth: Record<MonthString, Cents> = {};
  for (const category of input.categories) {
    if (category.kind !== "expense" || category.bucket !== "flexible") continue;
    for (const [m, cents] of Object.entries(category.actualByMonth)) flexActualByMonth[m] = (flexActualByMonth[m] ?? 0) + cents;
  }
  const flexProgress = flexMode ? budgetProgress(input.flexEntries, flexActualByMonth, month) : null;
  const flex: FlexSummary = {
    budgeted: flexProgress !== null,
    plannedCents: flexProgress?.budgetCents ?? 0,
    carryCents: flexProgress?.carryCents ?? 0,
    availableCents: flexProgress?.availableCents ?? 0,
    actualCents: flexActualByMonth[month] ?? 0,
    remainingCents: (flexProgress?.availableCents ?? 0) - (flexActualByMonth[month] ?? 0),
    rollover: flexProgress?.rollover ?? false,
    setThisMonth: input.flexEntries.some((entry) => entry.month === month),
    progress: flexProgress,
  };

  const rows: PlanRow[] = input.categories.map((category) => {
    const actual = category.actualByMonth[month] ?? 0;
    const inFlexible = flexMode && category.kind === "expense" && category.bucket === "flexible";
    const progress = inFlexible ? null : budgetProgress(category.entries, category.actualByMonth, month);
    const available = progress?.availableCents ?? 0;
    const remaining = category.kind === "income" ? Math.max(0, available - actual) : inFlexible ? 0 : available - actual;
    return {
      categoryId: category.categoryId,
      groupId: category.groupId,
      kind: category.kind,
      bucket: category.bucket,
      inFlexible,
      budgeted: inFlexible ? flex.budgeted : progress !== null,
      plannedCents: progress?.budgetCents ?? 0,
      carryCents: progress?.carryCents ?? 0,
      availableCents: available,
      actualCents: actual,
      remainingCents: remaining,
      rollover: progress?.rollover ?? false,
      setThisMonth: category.entries.some((entry) => entry.month === month),
      progress,
    };
  });

  const add = (totals: Totals, row: PlanRow) => {
    totals.plannedCents += row.plannedCents;
    totals.availableCents += row.availableCents;
    totals.actualCents += row.actualCents;
    totals.remainingCents += row.remainingCents;
  };

  const groups: BudgetPlan["groups"] = {};
  const buckets: BudgetPlan["buckets"] = { fixed: zeroTotals(), non_monthly: zeroTotals(), flexible: zeroTotals() };
  const income = zeroTotals();
  const expenses = zeroTotals();
  let budgetedCents = 0;
  let budgetedSpentCents = 0;
  let unbudgetedSpentCents = input.uncategorizedSpentCents ?? 0;

  for (const row of rows) {
    const group = (groups[row.groupId] ??= { ...zeroTotals(), flexibleActualCents: 0 });
    add(group, row);
    if (row.inFlexible) group.flexibleActualCents += row.actualCents;
    if (row.kind === "income") {
      add(income, row);
      continue;
    }
    if (row.inFlexible) {
      // Planned and remaining come from the flexible number below.
      expenses.actualCents += row.actualCents;
      buckets.flexible.actualCents += row.actualCents;
    } else {
      add(expenses, row);
      add(buckets[row.bucket], row);
    }
    if (row.budgeted) {
      if (!row.inFlexible) budgetedCents += row.availableCents;
      budgetedSpentCents += row.actualCents;
    } else {
      unbudgetedSpentCents += row.actualCents;
    }
  }
  expenses.actualCents += input.uncategorizedSpentCents ?? 0;

  if (flexMode) {
    expenses.plannedCents += flex.plannedCents;
    expenses.availableCents += flex.availableCents;
    buckets.flexible.plannedCents = flex.plannedCents;
    buckets.flexible.availableCents = flex.availableCents;
    buckets.flexible.remainingCents = flex.remainingCents;
    if (flex.budgeted) budgetedCents += flex.availableCents;
  }
  expenses.remainingCents = expenses.availableCents - expenses.actualCents;

  return {
    month,
    system,
    rows,
    flex,
    groups,
    buckets,
    income,
    expenses,
    leftToBudgetCents: income.plannedCents - expenses.plannedCents,
    budgetedCents,
    budgetedSpentCents,
    unbudgetedSpentCents,
  };
}

/**
 * Under the flexible number, each group's spending takes a bite out of it. Given the flexible amount available and
 * the groups' actuals in display order, returns what is left of the flexible number after each group.
 */
export function flexibleWaterfall(availableCents: Cents, actualCents: readonly Cents[]): Cents[] {
  let left = availableCents;
  return actualCents.map((actual) => (left -= actual));
}

/** Lines for the "how does this category's rollover work" popover. */
export type RolloverBreakdown = {
  rolledOverCents: Cents;
  plannedCents: Cents;
  availableCents: Cents;
  actualCents: Cents;
  /** What moves into next month when rollover is on (negative if overspent). */
  remainingCents: Cents;
};

export function rolloverBreakdown(progress: BudgetProgress): RolloverBreakdown {
  return {
    rolledOverCents: progress.carryCents,
    plannedCents: progress.budgetCents,
    availableCents: progress.availableCents,
    actualCents: progress.spentCents,
    remainingCents: progress.remainingCents,
  };
}

/** Amount as a share of a budget, 0 to 100, for a progress line. A zero budget with spending counts as full. */
export function usedPercent(actualCents: Cents, availableCents: Cents): number {
  if (availableCents <= 0) return actualCents > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, (actualCents / availableCents) * 100));
}

export function roundToStep(cents: Cents, step: Cents = SUGGESTION_STEP_CENTS): Cents {
  return Math.max(0, Math.round(cents / step) * step);
}

/** The `count` full months before `month` (oldest first): the history suggestions are drawn from. */
export function historyMonths(month: MonthString, count: number = SUGGESTION_MONTHS): MonthString[] {
  return Array.from({ length: count }, (_, i) => addMonths(month, -(count - i)));
}

/** Average of a category's monthly amounts over `months`, rounded to the step. Months with no data count as zero. */
export function suggestedAmount(actualByMonth: Readonly<Record<MonthString, Cents>>, months: readonly MonthString[]): Cents {
  if (months.length === 0) return 0;
  return roundToStep(averageCents(actualByMonth, months));
}

const averageCents = (actualByMonth: Readonly<Record<MonthString, Cents>>, months: readonly MonthString[]) =>
  months.reduce((sum, m) => sum + (actualByMonth[m] ?? 0), 0) / Math.max(1, months.length);

export type Suggestions = {
  /** Per category id (income and expense). */
  byCategory: Record<string, Cents>;
  /** One number for all flexible expense categories together, rounded once from their unrounded average. */
  flexibleCents: Cents;
};

/** Suggested budget from history: each category's average of the last full months, and the flexible total. */
export function suggestPlan(
  categories: readonly Pick<PlanCategoryInput, "categoryId" | "kind" | "bucket" | "actualByMonth">[],
  month: MonthString,
  count: number = SUGGESTION_MONTHS,
): Suggestions {
  const months = historyMonths(month, count);
  const byCategory: Record<string, Cents> = {};
  let flexible = 0;
  for (const category of categories) {
    byCategory[category.categoryId] = suggestedAmount(category.actualByMonth, months);
    if (category.kind === "expense" && category.bucket === "flexible") flexible += averageCents(category.actualByMonth, months);
  }
  return { byCategory, flexibleCents: roundToStep(flexible) };
}

/** The setup walkthrough's closing summary: budgeted income and expenses and what is left to budget or save. */
export function setupTotals(incomeCents: readonly Cents[], expenseCents: readonly Cents[], flexibleCents = 0) {
  const income = incomeCents.reduce((sum, c) => sum + c, 0);
  const expenses = expenseCents.reduce((sum, c) => sum + c, 0) + flexibleCents;
  return { incomeCents: income, expensesCents: expenses, leftCents: income - expenses };
}

/** Planned amount for each of `months`, summed over several budgets' histories. */
export function plannedSeries(entryLists: readonly (readonly BudgetEntry[])[], months: readonly MonthString[]): Cents[] {
  return months.map((m) => entryLists.reduce((sum, entries) => sum + plannedInMonth(entries, m), 0));
}

/** Actual amount for each of `months`, summed over several categories. */
export function actualSeries(actuals: readonly Readonly<Record<MonthString, Cents>>[], months: readonly MonthString[]): Cents[] {
  return months.map((m) => actuals.reduce((sum, byMonth) => sum + (byMonth[m] ?? 0), 0));
}

/** The 12 months of the year `month` is in. */
export function monthsOfYear(month: MonthString): MonthString[] {
  const year = month.slice(0, 4);
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

/** The Decade view's 10 calendar years, starting at the year of `month` (2026 to 2035 for any month of 2026). */
export function yearsOfDecade(month: MonthString): number[] {
  const start = Number(month.slice(0, 4));
  return Array.from({ length: 10 }, (_, i) => start + i);
}

export type PlannedGridCategory = {
  categoryId: string;
  groupId: string;
  kind: "income" | "expense";
  bucket: FlexBucket;
  entries: readonly BudgetEntry[];
};

export type PlannedGrid = {
  /** The column keys: "YYYY-MM" for a month grid, "YYYY" for a year grid. */
  columns: string[];
  /** Planned amount per category and column. Flexible expense categories in a flex budget have none (the flexible number covers them). */
  categories: Record<string, Cents[]>;
  /** Sum per category group (income groups, expense groups). */
  groups: Record<string, Cents[]>;
  /** Flex budgets: Fixed, Non-Monthly and the flexible number per column. */
  buckets: Record<FlexBucket, Cents[]>;
  /** The flexible number per column (all zero unless flex). */
  flex: Cents[];
  incomeTotals: Cents[];
  expenseTotals: Cents[];
};

/**
 * Planned amounts per column for a range: one column per month, or per year (each year adds up the planned amount in
 * effect for each of its months, so a year where budgets started part-way is lower). Each budget stays in effect until
 * a later row replaces it. A flex budget plans Fixed + Non-Monthly categories one by one plus the flexible number.
 */
export function buildPlannedGrid(
  system: BudgetSystem,
  categories: readonly PlannedGridCategory[],
  flexEntries: readonly BudgetEntry[],
  months: readonly MonthString[],
  by: "month" | "year",
): PlannedGrid {
  const columns = by === "month" ? [...months] : [...new Set(months.map((m) => m.slice(0, 4)))];
  const fold = (series: readonly Cents[]): Cents[] => {
    if (by === "month") return [...series];
    const years = sumByYear(months, series);
    return columns.map((year) => years[year] ?? 0);
  };
  const zero = () => columns.map(() => 0);
  const add = (into: Cents[], from: readonly Cents[]) => from.forEach((cents, i) => (into[i] = (into[i] ?? 0) + cents));

  const flexMode = system === "flex";
  const out: PlannedGrid = {
    columns,
    categories: {},
    groups: {},
    buckets: { fixed: zero(), non_monthly: zero(), flexible: zero() },
    flex: flexMode ? fold(plannedSeries([flexEntries], months)) : zero(),
    incomeTotals: zero(),
    expenseTotals: zero(),
  };
  for (const category of categories) {
    const covered = flexMode && category.kind === "expense" && category.bucket === "flexible";
    const series = covered ? zero() : fold(plannedSeries([category.entries], months));
    out.categories[category.categoryId] = series;
    add((out.groups[category.groupId] ??= zero()), series);
    if (category.kind === "income") add(out.incomeTotals, series);
    else {
      add(out.expenseTotals, series);
      add(out.buckets[category.bucket], series);
    }
  }
  if (flexMode) {
    add(out.expenseTotals, out.flex);
    out.buckets.flexible = [...out.flex];
  }
  return out;
}

/** Adds a monthly series up per year: `months` and `values` line up; returns year → total. */
export function sumByYear(months: readonly MonthString[], values: readonly Cents[]): Record<string, Cents> {
  const out: Record<string, Cents> = {};
  months.forEach((m, i) => {
    const year = m.slice(0, 4);
    out[year] = (out[year] ?? 0) + (values[i] ?? 0);
  });
  return out;
}
