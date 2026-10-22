/** Calendar dates are plain "YYYY-MM-DD" strings, never timestamps. */
export type DateString = string;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateString(value: string): value is DateString {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The date as seen in the given Date's local time zone. */
export function toLocalDateString(date: Date): DateString {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The date as seen in UTC (used on the server, where there is no user time zone yet). */
export function toUtcDateString(date: Date): DateString {
  return date.toISOString().slice(0, 10);
}

/** First day of the month containing `date`, and first day of the next month (exclusive end). */
export function monthBounds(date: DateString): { start: DateString; end: DateString } {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error(`Invalid date: ${date}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const pad = (n: number) => String(n).padStart(2, "0");
  return { start: `${year}-${pad(month)}-01`, end: `${nextYear}-${pad(nextMonth)}-01` };
}

// Date and month text is plain code, not `Intl`, for the same reason as money formatting (see money.ts): the phone's
// JavaScript engine does not implement every `Intl` option on iOS. English (US) only. The tests compare with `Intl`.
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const monthAbbreviation = (index: number) => MONTH_NAMES[index]!.slice(0, 3);

/** Formats "2026-03-07" as e.g. "Mar 7, 2026" without time zone shifts. Returns the input if it isn't a date. */
export function formatDateString(date: DateString): string {
  const match = DATE_RE.exec(date);
  if (!match) return date;
  return `${monthAbbreviation(Number(match[2]) - 1)} ${Number(match[3])}, ${Number(match[1])}`;
}

const MONTH_RE = /^(\d{4})-(\d{2})$/;

function parseMonth(month: string): { year: number; index: number } | null {
  const match = MONTH_RE.exec(month);
  if (!match) return null;
  const index = Number(match[2]) - 1;
  return index >= 0 && index < 12 ? { year: Number(match[1]), index } : null;
}

/** "March 2026" for "2026-03". Returns the input if it isn't a month. */
export function formatMonth(month: string): string {
  const parsed = parseMonth(month);
  return parsed ? `${MONTH_NAMES[parsed.index]} ${parsed.year}` : month;
}

/** "Mar 2026" for "2026-03". */
export function formatMonthShort(month: string): string {
  const parsed = parseMonth(month);
  return parsed ? `${monthAbbreviation(parsed.index)} ${parsed.year}` : month;
}

/** Chart axis label: "Oct" for most months; "Jan '26" for the first label and every January, so the year is clear. */
export function formatMonthTick(month: string, index: number): string {
  const parsed = parseMonth(month);
  if (!parsed) return month;
  const name = monthAbbreviation(parsed.index);
  return index === 0 || parsed.index === 0 ? `${name} '${String(parsed.year).slice(2)}` : name;
}

/** "May 2026 – Oct 2026", or just "October 2026" for a single month. */
export function formatMonthRange(from: string, to: string): string {
  return from === to ? formatMonth(from) : `${formatMonthShort(from)} – ${formatMonthShort(to)}`;
}
