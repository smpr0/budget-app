import { addDays, addMonthsToDate, formatDateString, isValidDateString, monthBounds } from "./dates";

/**
 * Date ranges for the Reports page: a relative preset ("Last month") that is resolved against today every time it is
 * opened, or a fixed Start and End. Pure: callers pass `today`.
 */

export const RELATIVE_RANGES = [
  { id: "last-7-days", label: "Last 7 days" },
  { id: "last-14-days", label: "Last 14 days" },
  { id: "last-30-days", label: "Last 30 days" },
  { id: "this-month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "this-year", label: "This year" },
  { id: "last-year", label: "Last year" },
] as const;

export type RelativeRangeId = (typeof RELATIVE_RANGES)[number]["id"];

export type RangeSpec = { kind: "preset"; preset: RelativeRangeId } | { kind: "custom"; from: string; to: string };

/** Longest range a report covers (five years of days). */
export const MAX_RANGE_DAYS = 366 * 5;

export const DEFAULT_RANGE: RangeSpec = { kind: "preset", preset: "this-month" };

/** The inclusive first and last day. Weeks are not special here: "last 7 days" is today and the six days before. */
export function resolveRange(spec: RangeSpec, today: string): { from: string; to: string } {
  if (spec.kind === "custom") return { from: spec.from, to: spec.to };
  const year = Number(today.slice(0, 4));
  switch (spec.preset) {
    case "last-7-days":
      return { from: addDays(today, -6), to: today };
    case "last-14-days":
      return { from: addDays(today, -13), to: today };
    case "last-30-days":
      return { from: addDays(today, -29), to: today };
    case "this-month": {
      const { start, end } = monthBounds(today);
      return { from: start, to: addDays(end, -1) };
    }
    case "last-month": {
      const { start, end } = monthBounds(addMonthsToDate(`${today.slice(0, 7)}-01`, -1));
      return { from: start, to: addDays(end, -1) };
    }
    case "this-year":
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    case "last-year":
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

/** Whether Start and End are real dates in order and the range is not longer than `MAX_RANGE_DAYS`. */
export function isValidCustomRange(from: string, to: string): boolean {
  if (!isValidDateString(from) || !isValidDateString(to) || from > to) return false;
  return (Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8))) / 86_400_000 < MAX_RANGE_DAYS;
}

/** "Last month", or "Oct 1, 2026 - Oct 31, 2026" for a fixed range. */
export function rangeLabel(spec: RangeSpec): string {
  if (spec.kind === "preset") return RELATIVE_RANGES.find((r) => r.id === spec.preset)!.label;
  return `${formatDateString(spec.from)} - ${formatDateString(spec.to)}`;
}

/** The range as dates, e.g. for a subtitle: "Oct 1, 2026 - Oct 31, 2026". */
export function resolvedRangeLabel(spec: RangeSpec, today: string): string {
  const { from, to } = resolveRange(spec, today);
  return `${formatDateString(from)} - ${formatDateString(to)}`;
}
