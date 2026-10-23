import { addMonthsToDate, type DateString, formatDateString } from "./dates";
import { monthOf, monthsBetween } from "./budgets";
import type { Cents } from "./money";

// Savings goals: progress toward a target, what to save each month, and whether the date is realistic. Pure code:
// callers pass balances, history and `today`.

export const GOAL_TYPES = ["savings"] as const;
export type GoalType = (typeof GOAL_TYPES)[number];

export const GOAL_STATUSES = ["active", "completed", "archived"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

/** A share of an account is stored in basis points: 10000 is 100%, 6000 is 60%. */
export const FULL_SHARE_BPS = 10_000;

/** How many recent months of balance change the projected date is based on. */
export const PROJECTION_MONTHS = 3;

export type GoalLink = { balanceCents: Cents; shareBps: number };

/**
 * Progress toward a goal: the saved amount typed in by hand plus each linked account's balance times its share.
 * An overdrawn account contributes nothing rather than pulling the goal below what was saved elsewhere.
 */
export function goalProgress(manualCents: Cents, links: readonly GoalLink[]): Cents {
  return links.reduce(
    (sum, link) => sum + Math.round((Math.max(0, link.balanceCents) * link.shareBps) / FULL_SHARE_BPS),
    manualCents,
  );
}

/**
 * What to save each month to reach the target by its date: the remaining amount divided by the months left, rounded
 * up to a whole cent. The current month counts as a month left, so a target in the same month (or already past) is
 * the whole remainder at once. Null when there is no date or the goal is already met.
 */
export function monthlyNeeded(opts: {
  targetCents: Cents | null;
  progressCents: Cents;
  targetDate: DateString | null;
  today: DateString;
}): Cents | null {
  if (opts.targetCents === null) return null;
  const remaining = opts.targetCents - opts.progressCents;
  if (opts.targetDate === null || remaining <= 0) return null;
  const monthsLeft = Math.max(1, monthsBetween(monthOf(opts.today), monthOf(opts.targetDate)));
  return Math.ceil(remaining / monthsLeft);
}

/** The average of the most recent `PROJECTION_MONTHS` monthly changes (oldest first), or null with no history. */
export function averageMonthlyChange(changes: readonly Cents[]): Cents | null {
  const recent = changes.slice(-PROJECTION_MONTHS);
  if (recent.length === 0) return null;
  return Math.round(recent.reduce((sum, change) => sum + change, 0) / recent.length);
}

/**
 * When the goal would be reached at the recent saving pace: today if it is already met, null if the pace is zero or
 * negative (or unknown).
 */
export function projectedDate(opts: { targetCents: Cents | null; progressCents: Cents; averageMonthlyCents: Cents | null; today: DateString }): DateString | null {
  if (opts.targetCents === null) return null;
  const remaining = opts.targetCents - opts.progressCents;
  if (remaining <= 0) return opts.today;
  if (opts.averageMonthlyCents === null || opts.averageMonthlyCents <= 0) return null;
  return addMonthsToDate(opts.today, Math.ceil(remaining / opts.averageMonthlyCents));
}

export type GoalProgressStatus = "complete" | "overdue" | "on_track" | "behind" | "no_date" | "no_target" | "needs_history";

/**
 * Where a goal stands (business rule 4): complete, on track when the projection meets the date, otherwise behind.
 * Without a projection it depends on `paceKnown`: if the recent saving pace was measured and it is flat or negative the
 * goal is behind (it will never get there at this rate); if there is nothing to measure it needs history.
 */
export function goalStatus(opts: {
  targetCents: Cents | null;
  progressCents: Cents;
  targetDate: DateString | null;
  projected: DateString | null;
  paceKnown?: boolean;
  today: DateString;
}): GoalProgressStatus {
  if (opts.targetCents === null) return "no_target";
  if (opts.progressCents >= opts.targetCents) return "complete";
  if (opts.targetDate === null) return "no_date";
  if (opts.today > opts.targetDate) return "overdue";
  if (opts.projected === null) return opts.paceKnown ? "behind" : "needs_history";
  return opts.projected <= opts.targetDate ? "on_track" : "behind";
}

const STANDING_LABELS: Record<GoalProgressStatus, string> = {
  no_target: "Open-ended savings",
  complete: "Target reached",
  on_track: "On track",
  behind: "Behind",
  overdue: "Past its date",
  needs_history: "Needs a few months of history",
  no_date: "No target date",
};

/** A goal's state in words, for any screen. Completed and archived goals say so; active ones use where they stand. */
export function goalStandingLabel(opts: { status: GoalStatus; standing: GoalProgressStatus | null; completedOn: DateString | null }): string | null {
  if (opts.status === "completed") return opts.completedOn ? `Completed ${formatDateString(opts.completedOn)}` : "Completed";
  if (opts.status === "archived") return "Archived";
  return opts.standing ? STANDING_LABELS[opts.standing] : null;
}

/**
 * The amount a goal sets aside each month in the budget: the planned amount the person chose, else what is needed to
 * hit the date, else nothing. An inactive goal sets nothing aside.
 */
export function goalBudgetCents(opts: { status: GoalStatus; plannedMonthlyCents: Cents | null; neededCents: Cents | null }): Cents {
  if (opts.status !== "active") return 0;
  return opts.plannedMonthlyCents ?? opts.neededCents ?? 0;
}

/** How much of an account is still unallocated, given the shares other goals already hold on it. */
export function freeShareBps(otherShares: readonly number[]): number {
  return Math.max(0, FULL_SHARE_BPS - otherShares.reduce((sum, share) => sum + share, 0));
}
