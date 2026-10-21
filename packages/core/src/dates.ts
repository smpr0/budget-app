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

/** Formats "2026-03-07" as e.g. "Mar 7, 2026" without time zone shifts. */
export function formatDateString(date: DateString, locale = "en-US"): string {
  const match = DATE_RE.exec(date);
  if (!match) return date;
  const value = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(value);
}
