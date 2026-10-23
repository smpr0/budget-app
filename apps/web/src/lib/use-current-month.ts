import { monthOf, toUtcDateString } from "@budget/core";
import { useSyncExternalStore } from "react";

const subscribeNever = () => () => {};
const currentMonthSnapshot = () => monthOf(toUtcDateString(new Date()));

/**
 * The current UTC month ("YYYY-MM"), or null while rendering on the server: the clock is only read in the browser, so
 * prerendered pages never depend on it. Queries that need the month wait for it with `skipToken`.
 */
export function useCurrentMonth(): string | null {
  return useSyncExternalStore(subscribeNever, currentMonthSnapshot, () => null);
}
