import { addDays, addMonthsToDate, daysBetween, formatDateString, type DateString } from "./dates";
import { type Cents, formatCents } from "./money";

// Recurring bills, subscriptions and paychecks: finding them in transaction history, predicting the next one, and
// telling whether it has been paid. Everything here is pure (no database, no clock: callers pass `today`).

export const RECURRING_FREQUENCIES = ["weekly", "biweekly", "semimonthly", "monthly", "quarterly", "yearly"] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

/** A recurring item is either a bill (money out) or income (money in). The sign of its expected amount agrees. */
export const RECURRING_KINDS = ["expense", "income"] as const;
export type RecurringKind = (typeof RECURRING_KINDS)[number];

export const RECURRING_STATUSES =["suggested", "confirmed", "dismissed"] as const;
export type RecurringStatus = (typeof RECURRING_STATUSES)[number];

export const RECURRING_SOURCES = ["detected", "manual"] as const;
export type RecurringSource = (typeof RECURRING_SOURCES)[number];

export const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  weekly: "Weekly",
  biweekly: "Every 2 weeks",
  semimonthly: "Twice a month",
  monthly: "Monthly",
  quarterly: "Every 3 months",
  yearly: "Yearly",
};

/** Typical days between occurrences, used to judge regularity and "possibly cancelled". */
const INTERVAL_DAYS: Record<RecurringFrequency, number> = {
  weekly: 7,
  biweekly: 14,
  semimonthly: 15,
  monthly: 30,
  quarterly: 91,
  yearly: 365,
};

/** How far a gap may stray from the typical interval and still count as regular (days). */
const GAP_TOLERANCE: Record<RecurringFrequency, number> = {
  weekly: 2,
  biweekly: 3,
  semimonthly: 3,
  monthly: 4,
  quarterly: 8,
  yearly: 10,
};

export function intervalDays(frequency: RecurringFrequency): number {
  return INTERVAL_DAYS[frequency];
}

/** How many times a year each frequency happens (twice a month is 24, every 2 weeks is 26). */
const PER_YEAR: Record<RecurringFrequency, number> = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12, quarterly: 4, yearly: 1 };

/** What an amount that repeats at `frequency` comes to in an average month, rounded to a whole cent. */
export function monthlyEquivalentCents(amountCents: Cents, frequency: RecurringFrequency): Cents {
  return Math.round((amountCents * PER_YEAR[frequency]) / 12);
}

/** Amounts within this fraction of each other count as the same recurring amount (rule 1). */
export const AMOUNT_TOLERANCE = 0.1;
/** Amounts that differ by more than this are a variable bill (utilities): the expected amount is an average. */
export const VARIABLE_SPREAD = 0.03;
export const MIN_OCCURRENCES = 3;
/** A payment counts as this bill if it lands within this many days of the expected date, and within 20% of the amount. */
export const MATCH_DAYS = 5;
export const MATCH_AMOUNT_TOLERANCE = 0.2;
/** A bill is overdue this many days after its date with no matching payment. */
export const OVERDUE_AFTER_DAYS = 3;

// ---- Merchants ----------------------------------------------------------------------------------------------------

/** Payment processors that prefix the real merchant: "SQ *COFFEE HOUSE", "PAYPAL *SPOTIFY". */
const PROCESSOR_PREFIX = /^(sq|tst|pp|paypal|sp)\s*\*\s*/i;

/**
 * A stable key for "the same merchant": lower case, processor prefixes and numbers (store numbers, phone numbers,
 * reference codes) removed, punctuation collapsed, and only the first three words kept, so "STARBUCKS #1234 SEATTLE"
 * and "Starbucks #5678 Portland" group together. Different merchants with similar first words can still collide;
 * the person can dismiss or edit a suggestion.
 */
export function merchantKey(merchant: string): string {
  const words = merchant
    .trim()
    .replace(PROCESSOR_PREFIX, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word !== "" && !/^\d+$/.test(word))
    // Reference codes such as "x1234" or "a1b2c3d4": letters mixed with 3 or more digits, not a brand name ("1password" stays).
    .filter((word) => !(/[a-z]/.test(word) && (word.match(/\d/g)?.length ?? 0) >= 3));
  return words.slice(0, 3).join(" ");
}

/**
 * Whether two merchant keys are the same merchant. Equal keys match, and so does a shorter key that starts the longer
 * one on a word boundary, because a name typed by hand ("Netflix") has to find the bank's version of it
 * ("NETFLIX.COM 866-579-7172", key "netflix com"). An empty key matches nothing.
 */
export function keysMatch(a: string, b: string): boolean {
  if (a === "" || b === "") return false;
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

// ---- Dates --------------------------------------------------------------------------------------------------------

/**
 * The expected date after `last`. Twice a month is approximate: from the first half of the month it is 15 days
 * later (clamped to the month's end); from the second half it is the same day minus 15 in the next month.
 */
export function nextOccurrence(last: DateString, frequency: RecurringFrequency): DateString {
  switch (frequency) {
    case "weekly":
      return addDays(last, 7);
    case "biweekly":
      return addDays(last, 14);
    case "semimonthly": {
      const day = Number(last.slice(8, 10));
      if (day <= 15) {
        const plus = addDays(last, 15);
        // Stay within the month ("Feb 15" + 15 would be March 2).
        return plus.slice(0, 7) === last.slice(0, 7) ? plus : lastDayOfMonth(last);
      }
      return addMonthsToDate(`${last.slice(0, 8)}01`, 1).slice(0, 8) + String(Math.max(1, day - 15)).padStart(2, "0");
    }
    case "monthly":
      return addMonthsToDate(last, 1);
    case "quarterly":
      return addMonthsToDate(last, 3);
    case "yearly":
      return addMonthsToDate(last, 12);
  }
}

function lastDayOfMonth(date: DateString): DateString {
  const next = addMonthsToDate(`${date.slice(0, 8)}01`, 1);
  return addDays(next, -1);
}

// ---- Detection ----------------------------------------------------------------------------------------------------

export type RecurringCandidate = { date: DateString; amountCents: Cents; merchant: string };

export type DetectedRecurring = {
  merchantKey: string;
  /** What to show: the merchant text of the most recent transaction. */
  merchant: string;
  frequency: RecurringFrequency;
  /** Signed: negative is a bill, positive is income. */
  expectedAmountCents: Cents;
  variable: boolean;
  /** The oldest payment of the run that was recognised. */
  firstDate: DateString;
  lastDate: DateString;
  nextDate: DateString;
  occurrences: number;
};

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** The frequency whose rhythm the gaps (in days) follow, or null if they aren't regular enough. */
export function classifyGaps(gaps: readonly number[]): RecurringFrequency | null {
  if (gaps.length < MIN_OCCURRENCES - 1) return null;
  const m = median(gaps);

  let frequency: RecurringFrequency | null = null;
  if (m >= 6 && m <= 8) frequency = "weekly";
  else if (m >= 12 && m <= 17) {
    // Every 2 weeks is a steady 14 days; twice a month alternates 14, 15 and 16 with the calendar.
    frequency = Math.max(...gaps) - Math.min(...gaps) <= 2 && m <= 14.5 ? "biweekly" : "semimonthly";
  } else if (m >= 27 && m <= 34) frequency = "monthly";
  else if (m >= 85 && m <= 97) frequency = "quarterly";
  else if (m >= 355 && m <= 376) frequency = "yearly";
  if (!frequency) return null;

  // At least 80% of the gaps must be close to the typical interval.
  const typical = INTERVAL_DAYS[frequency];
  const regular = gaps.filter((gap) => Math.abs(gap - typical) <= GAP_TOLERANCE[frequency] + (frequency === "semimonthly" ? 1 : 0));
  return regular.length / gaps.length >= 0.8 ? frequency : null;
}

/**
 * Finds recurring charges and income (rule 1): 3 or more transactions from one merchant, in one direction, at a
 * regular interval, with amounts within 10% of each other. Only the most recent run of similar amounts counts, so a
 * price change doesn't hide a subscription that has been steady since. The caller leaves transfers out. Zero amounts
 * are ignored.
 */
export function detectRecurring(candidates: readonly RecurringCandidate[]): DetectedRecurring[] {
  const groups = new Map<string, RecurringCandidate[]>();
  for (const candidate of candidates) {
    if (candidate.amountCents === 0) continue;
    const key = merchantKey(candidate.merchant);
    if (key === "") continue;
    const groupKey = `${key}|${candidate.amountCents < 0 ? "out" : "in"}`;
    const group = groups.get(groupKey);
    if (group) group.push(candidate);
    else groups.set(groupKey, [candidate]);
  }

  const found: DetectedRecurring[] = [];
  for (const [groupKey, group] of groups) {
    if (group.length < MIN_OCCURRENCES) continue;
    const key = groupKey.split("|")[0]!;
    // Oldest first; two charges on one day count once.
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    const unique = sorted.filter((c, i) => i === 0 || c.date !== sorted[i - 1]!.date);

    // The newest run whose amounts are all within the tolerance of each other.
    let run = [unique[unique.length - 1]!];
    for (let i = unique.length - 2; i >= 0; i--) {
      const candidate = unique[i]!;
      const abs = [...run, candidate].map((c) => Math.abs(c.amountCents));
      if ((Math.max(...abs) - Math.min(...abs)) / Math.max(...abs) > AMOUNT_TOLERANCE) break;
      run = [candidate, ...run];
    }
    if (run.length < MIN_OCCURRENCES) continue;

    const gaps = run.slice(1).map((c, i) => daysBetween(run[i]!.date, c.date));
    const frequency = classifyGaps(gaps);
    if (!frequency) continue;

    const absAmounts = run.map((c) => Math.abs(c.amountCents));
    const variable = (Math.max(...absAmounts) - Math.min(...absAmounts)) / Math.max(...absAmounts) > VARIABLE_SPREAD;
    const last = run[run.length - 1]!;
    const sign = last.amountCents < 0 ? -1 : 1;
    const recent = absAmounts.slice(-3);
    const expected = variable ? Math.round(recent.reduce((sum, a) => sum + a, 0) / recent.length) : Math.abs(last.amountCents);

    found.push({
      merchantKey: key,
      merchant: last.merchant.trim(),
      frequency,
      expectedAmountCents: sign * expected,
      variable,
      firstDate: run[0]!.date,
      lastDate: last.date,
      nextDate: nextOccurrence(last.date, frequency),
      occurrences: run.length,
    });
  }
  return found.sort((a, b) => a.merchantKey.localeCompare(b.merchantKey) || a.expectedAmountCents - b.expectedAmountCents);
}

// ---- Following a confirmed item ----------------------------------------------------------------------------------

export type RecurringItemState = {
  merchantKey: string;
  frequency: RecurringFrequency;
  /** Signed. */
  expectedAmountCents: Cents;
  variable: boolean;
  lastDate: DateString | null;
  nextDate: DateString;
};

const sameDirection = (a: Cents, b: Cents) => (a < 0) === (b < 0) && a !== 0 && b !== 0;

/**
 * The transaction that paid the item's next occurrence, if any: same merchant and direction, dated on or after
 * `MATCH_DAYS` before the expected date and after the previous payment, with an amount within 20% of what was
 * expected. A late payment still counts (there is no upper limit), because the alternative is a bill stuck as
 * overdue after it was paid; the closest date wins.
 */
export function findPayment(item: RecurringItemState, candidates: readonly RecurringCandidate[]): RecurringCandidate | null {
  const earliest = addDays(item.nextDate, -MATCH_DAYS);
  const matches = candidates.filter(
    (c) =>
      keysMatch(merchantKey(c.merchant), item.merchantKey) &&
      sameDirection(c.amountCents, item.expectedAmountCents) &&
      c.date >= earliest &&
      (item.lastDate === null || c.date > item.lastDate) &&
      Math.abs(Math.abs(c.amountCents) - Math.abs(item.expectedAmountCents)) <= MATCH_AMOUNT_TOLERANCE * Math.abs(item.expectedAmountCents),
  );
  if (matches.length === 0) return null;
  return matches.reduce((best, c) =>
    Math.abs(daysBetween(item.nextDate, c.date)) < Math.abs(daysBetween(item.nextDate, best.date)) ? c : best,
  );
}

/**
 * Moves an item forward after a payment: the payment is the new last date, and the next date is one interval after it
 * (rule 3). Stepping repeats if the payment was so late that the next date would already be past.
 */
export function advanceAfterPayment(item: RecurringItemState, payment: RecurringCandidate): { lastDate: DateString; nextDate: DateString } {
  let next = nextOccurrence(payment.date, item.frequency);
  // Unreachable with a sane payment date, but never loop forever on odd input.
  for (let i = 0; i < 400 && next <= payment.date; i++) next = nextOccurrence(next, item.frequency);
  return { lastDate: payment.date, nextDate: next };
}

export type BillStatus = "paid" | "upcoming" | "due" | "overdue";

/**
 * Where a bill stands today (rule 4). *Overdue*: 3 or more days past the expected date with no payment found.
 * *Due*: expected within a week (or past, but not yet overdue). *Paid*: further out than that, and its last payment
 * was this month. Otherwise *upcoming*. The next payment is judged first, so a bill due in two days doesn't show as
 * paid just because last month's cycle was settled early this month.
 */
export function billStatus(item: Pick<RecurringItemState, "lastDate" | "nextDate">, today: DateString): BillStatus {
  const daysToNext = daysBetween(today, item.nextDate);
  if (daysToNext <= -OVERDUE_AFTER_DAYS) return "overdue";
  if (daysToNext <= 7) return "due";
  const paidThisMonth = item.lastDate !== null && item.lastDate.slice(0, 7) === today.slice(0, 7);
  return paidThisMonth ? "paid" : "upcoming";
}

/** True when a confirmed item has had no payment for two whole intervals (edge case: cancelled subscription). */
export function isPossiblyCancelled(item: Pick<RecurringItemState, "frequency" | "lastDate" | "nextDate">, today: DateString): boolean {
  const reference = item.lastDate ?? addDays(item.nextDate, -INTERVAL_DAYS[item.frequency]);
  return daysBetween(reference, today) > 2 * INTERVAL_DAYS[item.frequency];
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A bill's status in words, for any screen: "Overdue by 10 days", "Due in 3 days", "Paid · next Nov 17, 2026". */
export function billStatusLabel(item: { billStatus: BillStatus | null; daysUntilNext: number; nextDate: DateString }): string | null {
  const days = item.daysUntilNext;
  switch (item.billStatus) {
    case "overdue":
      return `Overdue by ${plural(-days, "day")}`;
    case "due":
      return days === 0 ? "Due today" : days > 0 ? `Due in ${plural(days, "day")}` : `Due ${plural(-days, "day")} ago`;
    case "paid":
      return `Paid · next ${formatDateString(item.nextDate)}`;
    case "upcoming":
      return `Next ${formatDateString(item.nextDate)}`;
    default:
      return null;
  }
}

/** "Price up: was $15.49, now $17.99", or null when the item has no price change to show. */
export function priceChangeLabel(previousAmountCents: Cents | null, expectedAmountCents: Cents): string | null {
  if (previousAmountCents === null) return null;
  const before = Math.abs(previousAmountCents);
  const now = Math.abs(expectedAmountCents);
  return `${now > before ? "Price up" : "Price down"}: was ${formatCents(before)}, now ${formatCents(now)}`;
}

export type PriceChange = { direction: "up" | "down"; differenceCents: Cents };

/** A price change is a new amount more than $1 and more than 5% away from the previous one (rule 5). */
export function priceChange(previousCents: Cents, newCents: Cents): PriceChange | null {
  const previous = Math.abs(previousCents);
  const current = Math.abs(newCents);
  const difference = current - previous;
  if (previous === 0 || Math.abs(difference) <= 100 || Math.abs(difference) / previous <= 0.05) return null;
  return { direction: difference > 0 ? "up" : "down", differenceCents: Math.abs(difference) };
}
