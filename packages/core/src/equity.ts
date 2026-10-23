import type { Cents } from "./money";

/** How the company's share price is chosen. Fixed once the company is created; the price itself can change. */
export const EQUITY_VALUATION_METHODS = ["fmv_409a", "preferred", "custom"] as const;
export type EquityValuationMethod = (typeof EQUITY_VALUATION_METHODS)[number];
export const EQUITY_VALUATION_LABELS: Record<EquityValuationMethod, string> = {
  fmv_409a: "409a (FMV)",
  preferred: "Preferred price",
  custom: "Custom price",
};

export const EQUITY_COMPANY_STATUSES = ["private", "public"] as const;
export type EquityCompanyStatus = (typeof EQUITY_COMPANY_STATUSES)[number];

export const EQUITY_EMPLOYMENT_STATUSES = ["current", "former"] as const;
export type EquityEmploymentStatus = (typeof EQUITY_EMPLOYMENT_STATUSES)[number];
export const EQUITY_EMPLOYMENT_LABELS: Record<EquityEmploymentStatus, string> = { current: "Current employee", former: "Former employee" };

export const EQUITY_FUNDING_ROUNDS = ["pre_seed", "seed", "series_a", "series_b", "series_c", "series_d", "series_e_plus", "ipo"] as const;
export type EquityFundingRound = (typeof EQUITY_FUNDING_ROUNDS)[number];
export const EQUITY_FUNDING_LABELS: Record<EquityFundingRound, string> = {
  pre_seed: "Pre-seed",
  seed: "Seed",
  series_a: "Series A",
  series_b: "Series B",
  series_c: "Series C",
  series_d: "Series D",
  series_e_plus: "Series E or later",
  ipo: "IPO",
};

export const EQUITY_GRANT_TYPES = ["options", "rsu", "shares"] as const;
export type EquityGrantType = (typeof EQUITY_GRANT_TYPES)[number];
export const EQUITY_GRANT_LABELS: Record<EquityGrantType, string> = { options: "Stock options", rsu: "RSUs", shares: "Shares" };

export const EQUITY_VESTING_FREQUENCIES = ["monthly", "quarterly", "annually"] as const;
export type EquityVestingFrequency = (typeof EQUITY_VESTING_FREQUENCIES)[number];
const FREQUENCY_MONTHS: Record<EquityVestingFrequency, number> = { monthly: 1, quarterly: 3, annually: 12 };

/** Share prices are whole millionths of a dollar, so a $0.0412 409A price is stored exactly: 41200. */
export type Micros = number;
const MICROS_PER_DOLLAR = 1_000_000;
const MICROS_PER_CENT = 10_000;

/** "12.5" -> 12_500_000. Up to 6 decimals, no signs, no exponent. Null when it isn't a price. */
export function parsePriceToMicros(text: string): Micros | null {
  const match = /^\$?\s*(\d{1,9})(?:\.(\d{0,6}))?$/.exec(text.trim().replace(/,/g, ""));
  if (!match) return null;
  const dollars = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(6, "0"));
  return dollars * MICROS_PER_DOLLAR + fraction;
}

/** 41_200 -> "0.0412"; at least two decimals, never more than the price has. */
export function formatMicros(micros: Micros): string {
  const dollars = Math.floor(micros / MICROS_PER_DOLLAR);
  const fraction = String(micros % MICROS_PER_DOLLAR).padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${dollars}.${fraction}`;
}

/** Shares times price in cents, rounded to the nearest cent. Done in BigInt so big share counts stay exact. */
export function equityValueCents(shares: number, priceMicros: Micros): Cents {
  const product = BigInt(Math.max(0, Math.trunc(shares))) * BigInt(Math.max(0, Math.trunc(priceMicros)));
  return Number((product + BigInt(MICROS_PER_CENT / 2)) / BigInt(MICROS_PER_CENT));
}

export type EquityPrices = {
  valuationMethod: EquityValuationMethod;
  fmvPriceMicros: Micros | null;
  preferredPriceMicros: Micros | null;
  customPriceMicros: Micros | null;
};

/** The price the company's valuation method points at; zero when none was entered yet. */
export function activePriceMicros(prices: EquityPrices): Micros {
  const chosen =
    prices.valuationMethod === "fmv_409a"
      ? prices.fmvPriceMicros
      : prices.valuationMethod === "preferred"
        ? prices.preferredPriceMicros
        : prices.customPriceMicros;
  return chosen ?? 0;
}

export type EquityGrant = {
  type: EquityGrantType;
  quantity: number;
  /** Options only: what it costs to buy one share. */
  strikePriceMicros: Micros | null;
  /** "YYYY-MM-DD". */
  grantDate: string;
  cliffMonths: number;
  vestingMonths: number;
  vestingFrequency: EquityVestingFrequency;
};

/** Whole calendar months from one "YYYY-MM-DD" to another (a month counts once its day of the month is reached). */
export function wholeMonthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
}

/** How many shares have vested by `today`. Shares are always fully vested; nothing vests before the cliff. */
export function vestedQuantity(grant: EquityGrant, today: string): number {
  if (grant.type === "shares") return grant.quantity;
  const elapsed = wholeMonthsBetween(grant.grantDate, today);
  if (elapsed < 0 || elapsed < grant.cliffMonths) return 0;
  if (grant.vestingMonths <= 0 || elapsed >= grant.vestingMonths) return grant.quantity;
  const step = FREQUENCY_MONTHS[grant.vestingFrequency];
  const vestedMonths = Math.min(Math.floor(elapsed / step) * step, grant.vestingMonths);
  return Math.floor((grant.quantity * vestedMonths) / grant.vestingMonths);
}

/** What one share of the grant is worth: options are worth the price above their strike (never below zero). */
function perShareMicros(grant: EquityGrant, priceMicros: Micros): Micros {
  return grant.type === "options" ? Math.max(0, priceMicros - (grant.strikePriceMicros ?? 0)) : priceMicros;
}

export function grantValue(grant: EquityGrant, priceMicros: Micros, today: string) {
  const perShare = perShareMicros(grant, priceMicros);
  const vested = vestedQuantity(grant, today);
  return {
    vestedQuantity: vested,
    vestedCents: equityValueCents(vested, perShare),
    unvestedCents: equityValueCents(grant.quantity - vested, perShare),
  };
}

/** A company's value today across its grants: what has vested counts toward net worth, the rest is shown apart. */
export function companyEquityValue(grants: readonly EquityGrant[], priceMicros: Micros, today: string) {
  let vestedCents = 0;
  let unvestedCents = 0;
  for (const grant of grants) {
    const value = grantValue(grant, priceMicros, today);
    vestedCents += value.vestedCents;
    unvestedCents += value.unvestedCents;
  }
  return { vestedCents, unvestedCents, totalCents: vestedCents + unvestedCents };
}

/** A stored price as typed in a form field: empty when there is none. */
export const microsForInput = (micros: Micros | null): string => (micros === null ? "" : formatMicros(micros));
