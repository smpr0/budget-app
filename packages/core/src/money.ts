/**
 * Money is always stored and computed as integer minor units (cents).
 *
 * Display formatting is plain code, not `Intl`: the phone's JavaScript engine (Hermes) does not support every `Intl`
 * option on iOS (compact notation, for one), and plain code behaves the same everywhere. The app is US dollars only.
 * The tests check these functions against `Intl` for tens of thousands of values.
 */
export type Cents = number;

/** Groups the digits of a whole number in threes: 1234567 -> "1,234,567". */
function groupThousands(whole: number): string {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** US dollars with cents: $1,234.56, -$0.99. */
export function formatCents(cents: Cents): string {
  const abs = Math.round(Math.abs(cents));
  const remainder = String(abs % 100).padStart(2, "0");
  return `${cents < 0 ? "-" : ""}$${groupThousands(Math.floor(abs / 100))}.${remainder}`;
}

const COMPACT_UNITS = [
  ["T", 1e12],
  ["B", 1e9],
  ["M", 1e6],
  ["K", 1e3],
  ["", 1],
] as const;

/** Short currency for chart axes: $500, $1.2K, $3.5M, -$800. At most one decimal; a trailing ".0" is dropped. */
export function formatCentsCompact(cents: Cents): string {
  const abs = Math.round(Math.abs(cents));

  // Tenths of a unit, rounded half up using whole-number arithmetic (no floating-point surprises).
  const tenthsOf = (unitIndex: number) => {
    const step = COMPACT_UNITS[unitIndex]![1] * 10; // cents in a tenth of the unit
    const whole = Math.floor(abs / step);
    return whole + (2 * (abs - whole * step) >= step ? 1 : 0);
  };

  let unitIndex = COMPACT_UNITS.findIndex(([, size]) => abs >= size * 100);
  if (unitIndex === -1) unitIndex = COMPACT_UNITS.length - 1;
  let tenths = tenthsOf(unitIndex);
  // Rounding can reach 1000 of the unit (999.95K rounds to 1000K): that is shown as 1M instead.
  if (tenths >= 10_000 && unitIndex > 0) {
    unitIndex -= 1;
    tenths = tenthsOf(unitIndex);
  }

  const whole = Math.floor(tenths / 10);
  const tenth = tenths % 10;
  return `${cents < 0 ? "-" : ""}$${tenth === 0 ? whole : `${whole}.${tenth}`}${COMPACT_UNITS[unitIndex]![0]}`;
}

/** Plain "1234.50" text for an input field (no currency symbol, no grouping, keeps the sign). */
export function formatCentsForInput(cents: Cents): string {
  const abs = Math.abs(cents);
  const text = `${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return cents < 0 ? `-${text}` : text;
}

/**
 * Parses user or CSV input like "1,234.56", "$-12.5" or "(12.50)" into cents
 * without going through floating point. Returns null for invalid input.
 */
export function parseAmountToCents(input: string): Cents | null {
  let s = input.trim().replace(/[$,\s]/g, "");
  let negative = false;

  if (s.startsWith("(") && s.endsWith(")")) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }

  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!match || s === "" || s === ".") return null;

  const whole = Number(match[1] || "0");
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const cents = whole * 100 + fraction;

  return negative ? -cents : cents;
}

export function sumCents(amounts: readonly Cents[]): Cents {
  return amounts.reduce((total, amount) => total + amount, 0);
}
