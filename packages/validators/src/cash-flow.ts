import { CASH_FLOW_PERIODS, isValidPeriodKey } from "@budget/core";
import { z } from "zod";

/** In `categoryIds`, this stands for transactions without a category (the same word the transaction filter uses). */
export const CASH_FLOW_UNCATEGORIZED = "none";

/** How many periods the bar chart may load, per type (about ten years of months at most). */
export const CASH_FLOW_MAX_PERIODS = { month: 120, quarter: 40, year: 10 } as const;

/** Narrows everything on the Cash Flow page. A missing or empty list means "all". */
export const cashFlowFilterInput = z.object({
  accountIds: z.array(z.string().min(1)).max(200).optional(),
  categoryIds: z.array(z.string().min(1)).max(500).optional(),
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
