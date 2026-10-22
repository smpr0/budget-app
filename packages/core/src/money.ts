/**
 * Money is always stored and computed as integer minor units (cents).
 * Floats are only produced by Intl at display time.
 */
export type Cents = number;

export function formatCents(
  cents: Cents,
  currency = "USD",
  locale = "en-US",
): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    cents / 100,
  );
}

/** Short currency for chart axes: $500, $1.2K, $3.5M, -$800. */
export function formatCentsCompact(cents: Cents, currency = "USD", locale = "en-US"): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(cents / 100);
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
