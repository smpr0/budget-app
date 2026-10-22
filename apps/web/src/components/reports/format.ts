import { formatMonth } from "@/components/budget/month";

/** "Oct" for most months; "Jan '26" for the first tick and every January, so the year is never ambiguous. */
export function formatMonthTick(month: string, index: number): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const name = new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return index === 0 || m === 1 ? `${name} '${String(year).slice(2)}` : name;
}

/** "Oct 2026" */
export function formatMonthShort(month: string): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** "May 2026 – Oct 2026", or a single month when the range is one month. */
export function formatRange(from: string, to: string): string {
  return from === to ? formatMonth(from) : `${formatMonthShort(from)} – ${formatMonthShort(to)}`;
}
