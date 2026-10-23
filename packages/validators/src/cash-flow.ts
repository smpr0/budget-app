import { BUCKET_TYPES, CASH_FLOW_PERIODS, isValidBucketKey, isValidCustomRange, isValidDateString, isValidPeriodKey, REPORT_TABS, RELATIVE_RANGES, type RelativeRangeId } from "@budget/core";
import { z } from "zod";

/** In `categoryIds`, this stands for transactions without a category (the same word the transaction filter uses). */
export const CASH_FLOW_UNCATEGORIZED = "none";

/** How many periods the bar chart may load, per type (about ten years of months at most). */
export const CASH_FLOW_MAX_PERIODS = { month: 120, quarter: 40, year: 10 } as const;

/** Narrows everything on the Cash Flow page. A missing or empty list means "all". */
export const cashFlowFilterInput = z.object({
  accountIds: z.array(z.string().min(1)).max(200).optional(),
  categoryIds: z.array(z.string().min(1)).max(500).optional(),
  /** Merchant names, lower case and trimmed. */
  merchants: z.array(z.string().min(1).max(200)).max(200).optional(),
});
export type CashFlowFilter = z.infer<typeof cashFlowFilterInput>;

export const cashFlowPeriodsInput = z
  .object({
    type: z.enum(CASH_FLOW_PERIODS),
    /** How many periods to return, ending with the current one. */
    count: z.number().int().min(1),
    filters: cashFlowFilterInput.optional(),
  })
  .refine((v) => v.count <= CASH_FLOW_MAX_PERIODS[v.type], { message: "Too many periods", path: ["count"] });

export const cashFlowBreakdownInput = z.object({
  period: z.string().refine(isValidPeriodKey, { message: "Not a month, quarter or year" }),
  filters: cashFlowFilterInput.optional(),
});

// ---- Drill-down: one category, group or merchant ----------------------------------------------------------------------

export const DRILL_KINDS = ["category", "group", "merchant"] as const;

/** A category or group id ("none" for uncategorized), or a merchant name. */
export const drillTargetInput = z.object({ kind: z.enum(DRILL_KINDS), id: z.string().min(1).max(200) });
export type DrillTarget = z.infer<typeof drillTargetInput>;

/** How many buckets the drill-down chart may load, per bucket type. */
export const DRILL_MAX_BUCKETS = { day: 365, week: 156, month: 120, quarter: 40, year: 10 } as const;

export const drillPeriodsInput = z
  .object({
    target: drillTargetInput,
    type: z.enum(BUCKET_TYPES),
    count: z.number().int().min(1),
    filters: cashFlowFilterInput.optional(),
  })
  .refine((v) => v.count <= DRILL_MAX_BUCKETS[v.type], { message: "Too many periods", path: ["count"] });

export const drillDetailInput = z
  .object({
    target: drillTargetInput,
    type: z.enum(BUCKET_TYPES),
    key: z.string(),
    /** Whether the page is about spending or income; the page learned it from `drillPeriods`. */
    side: z.enum(["expense", "income"]).optional(),
    filters: cashFlowFilterInput.optional(),
  })
  .refine((v) => isValidBucketKey(v.type, v.key), { message: "Not a valid period", path: ["key"] });

export const categoryUpdateInput = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Enter a name").max(60),
});

// ---- Reports page: any date range, saved reports ------------------------------------------------------------------------

const calendarDate = z.string().refine(isValidDateString, { message: "Not a date" });

/** Start and End dates (inclusive), at most five years apart. */
export const reportDatesInput = z
  .object({ from: calendarDate, to: calendarDate, filters: cashFlowFilterInput.optional() })
  .refine((v) => isValidCustomRange(v.from, v.to), { message: "Pick a start on or before the end, within five years", path: ["to"] });

const rangeSpec = z.union([
  z.object({ kind: z.literal("preset"), preset: z.custom<RelativeRangeId>((value) => RELATIVE_RANGES.some((r) => r.id === value)) }),
  z.object({ kind: z.literal("custom"), from: calendarDate, to: calendarDate }).refine((v) => isValidCustomRange(v.from, v.to), { message: "Invalid range" }),
]);

/** Everything needed to reopen a report exactly. A preset stays relative ("Last month" is last month whenever it is opened). */
export const savedReportConfig = z.object({
  tab: z.custom<(typeof REPORT_TABS)[number]["id"]>((value) => REPORT_TABS.some((t) => t.id === value)),
  range: rangeSpec,
  filters: cashFlowFilterInput,
  /** The chart type (trend, sankey, pie, breakdown, treemap). */
  chart: z.string().max(20),
  /** Category, group or merchant. */
  grouping: z.enum(["category", "group", "merchant"]),
  /** What shows under the Cash flow chart. */
  below: z.enum(["breakdown", "transactions"]),
  /** The trend bars' period; null picks one to fit the range. */
  bucket: z.enum(BUCKET_TYPES).nullable(),
  stacked: z.boolean(),
});
export type SavedReportConfig = z.infer<typeof savedReportConfig>;

export const MAX_SAVED_REPORTS = 50;
export const savedReportInput = z.object({ name: z.string().trim().min(1, "Enter a name").max(60), config: savedReportConfig });
export const savedReportIdInput = z.object({ id: z.string().min(1) });
