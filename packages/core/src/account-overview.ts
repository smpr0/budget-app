import { ACCOUNT_GROUPS, type AccountGroupKey, accountGroupOf, type AccountType } from "./accounts";
import { addDays, type DateString } from "./dates";
import type { Cents } from "./money";

// ---------- Credit utilization ----------

export type UtilizationBand = "good" | "watch" | "high";

/** Under 30% is good, 30 to 50% is worth watching, over 50% is high. Judged on the whole percent that is shown. */
export function utilizationBand(percent: number): UtilizationBand {
  if (percent < 30) return "good";
  if (percent <= 50) return "watch";
  return "high";
}

export const UTILIZATION_BAND_LABELS: Record<UtilizationBand, string> = {
  good: "Good",
  watch: "Watch",
  high: "High",
};

export type Utilization = { owedCents: Cents; limitCents: Cents; percent: number; band: UtilizationBand };

function utilizationOf(owedCents: Cents, limitCents: Cents): Utilization {
  const percent = Math.round((owedCents / limitCents) * 100);
  return { owedCents, limitCents, percent, band: utilizationBand(percent) };
}

/**
 * Amount owed divided by the credit limit. `balanceCents` is as stored (negative when money is owed); a card in
 * credit owes nothing. Null when the card has no limit, so there is nothing to measure against.
 */
export function creditUtilization(balanceCents: Cents, creditLimitCents: Cents | null | undefined): Utilization | null {
  if (!creditLimitCents || creditLimitCents <= 0) return null;
  return utilizationOf(Math.max(0, -balanceCents), creditLimitCents);
}

/** Utilization across every card that has a limit. Cards without one are left out and counted in `skipped`. */
export function overallUtilization(
  cards: readonly { balanceCents: Cents; creditLimitCents: Cents | null | undefined }[],
): (Utilization & { counted: number; skipped: number }) | null {
  let owed = 0;
  let limit = 0;
  let counted = 0;
  for (const card of cards) {
    if (!card.creditLimitCents || card.creditLimitCents <= 0) continue;
    owed += Math.max(0, -card.balanceCents);
    limit += card.creditLimitCents;
    counted += 1;
  }
  if (counted === 0) return null;
  return { ...utilizationOf(owed, limit), counted, skipped: cards.length - counted };
}

// ---------- Balance trend ----------

export type DatedChange = { date: DateString; cents: Cents };
export type TrendPoint = { date: DateString; cents: Cents };

export const TREND_DAYS = 84;
export const TREND_POINTS = 13; // one a week, ending today
export const CHANGE_DAYS = 30;

/** The balance at the end of `date`: the current balance minus everything that happened after it. */
export function balanceOn(currentCents: Cents, changes: readonly DatedChange[], date: DateString): Cents {
  let balance = currentCents;
  for (const change of changes) if (change.date > date) balance -= change.cents;
  return balance;
}

/** Weekly balances over the last 12 weeks, oldest first, ending today. `changes` must cover that whole period. */
export function balanceTrend(currentCents: Cents, changes: readonly DatedChange[], today: DateString): TrendPoint[] {
  const step = TREND_DAYS / (TREND_POINTS - 1);
  return Array.from({ length: TREND_POINTS }, (_, i) => {
    const date = addDays(today, -TREND_DAYS + i * step);
    return { date, cents: balanceOn(currentCents, changes, date) };
  });
}

export type GroupChange = {
  /** The group's value now and a month ago, as shown: assets as they are, liabilities as the amount owed. */
  currentCents: Cents;
  previousCents: Cents;
  changeCents: Cents;
  /** Null when there was nothing a month ago to compare with. */
  percent: number | null;
  /** More assets or less debt is favourable. */
  favourable: boolean;
};

/** A group's total and its change over the last month. `balances` are stored (liabilities negative). */
export function groupChange(
  side: "asset" | "liability",
  balances: readonly { currentCents: Cents; previousCents: Cents }[],
): GroupChange {
  const sign = side === "liability" ? -1 : 1;
  const currentCents = sign * balances.reduce((sum, b) => sum + b.currentCents, 0) || 0;
  const previousCents = sign * balances.reduce((sum, b) => sum + b.previousCents, 0) || 0;
  const changeCents = currentCents - previousCents;
  const percent = previousCents === 0 ? null : Math.round((changeCents / Math.abs(previousCents)) * 1000) / 10;
  return {
    currentCents,
    previousCents,
    changeCents,
    percent,
    favourable: side === "asset" ? changeCents >= 0 : changeCents <= 0,
  };
}

/** Plain-text description of a trend, for screen readers and as the chart's text equivalent. */
export function describeTrend(points: readonly TrendPoint[], format: (cents: Cents) => string): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return "No balance history";
  const values = points.map((p) => p.cents);
  return `Balance went from ${format(first.cents)} to ${format(last.cents)} over 12 weeks (low ${format(Math.min(...values))}, high ${format(Math.max(...values))})`;
}

/** Points for an SVG polyline in a width x height box, with padding; a flat series sits in the middle. */
export function sparklinePoints(values: readonly number[], width: number, height: number, pad = 2): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const usableW = width - pad * 2;
  const usableH = height - pad * 2;
  return values
    .map((value, i) => {
      const x = pad + (values.length === 1 ? usableW / 2 : (i / (values.length - 1)) * usableW);
      const y = span === 0 ? height / 2 : pad + (1 - (value - min) / span) * usableH;
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
    })
    .join(" ");
}

// ---------- Summary (Assets and Liabilities by group) ----------

/**
 * Each value's share of the total in tenths of a percent (1000 = 100%), rounded so the shares add up to exactly 1000
 * (largest remainder). All zeros when there is nothing to share.
 */
export function sharesInTenths(values: readonly number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((value) => (value / total) * 1000);
  const shares = exact.map(Math.floor);
  let missing = 1000 - shares.reduce((sum, share) => sum + share, 0);
  const byRemainder = exact.map((value, i) => ({ i, remainder: value - Math.floor(value) })).sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (const { i } of byRemainder) {
    if (missing <= 0) break;
    if (values[i]! > 0) {
      shares[i]! += 1;
      missing -= 1;
    }
  }
  return shares;
}

export type SummaryPart = {
  key: AccountGroupKey;
  label: string;
  /** Assets as they are; liabilities as the amount owed (positive). */
  cents: Cents;
  /** Share of the bar, in percent with one decimal; groups that are zero or negative take no share. */
  percent: number;
};

export type SummarySide = { totalCents: Cents; parts: SummaryPart[] };

/** Assets and liabilities broken down by group, for the Summary card. Parts add up to the net-worth figures. */
export function summarizeByGroup(accounts: readonly { type: AccountType; balanceCents: Cents }[]) {
  const totals = new Map<AccountGroupKey, Cents>();
  for (const account of accounts) {
    const key = accountGroupOf(account.type).key;
    totals.set(key, (totals.get(key) ?? 0) + account.balanceCents);
  }
  const build = (side: "asset" | "liability"): SummarySide => {
    const sign = side === "liability" ? -1 : 1;
    const parts = ACCOUNT_GROUPS.filter((group) => group.side === side).map((group) => ({
      key: group.key,
      label: group.label,
      cents: sign * (totals.get(group.key) ?? 0) || 0,
    }));
    const shares = sharesInTenths(parts.map((part) => Math.max(0, part.cents)));
    return {
      totalCents: parts.reduce((sum, part) => sum + part.cents, 0),
      parts: parts.map((part, i) => ({ ...part, percent: shares[i]! / 10 })),
    };
  };
  const assets = build("asset");
  const liabilities = build("liability");
  return { assets, liabilities, netWorthCents: assets.totalCents - liabilities.totalCents };
}
