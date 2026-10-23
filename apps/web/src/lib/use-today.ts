import { toLocalDateString } from "@budget/core";
import { useSyncExternalStore } from "react";

const subscribeNever = () => () => {};
const todaySnapshot = () => toLocalDateString(new Date());

/** Today's date ("YYYY-MM-DD") in the browser's time zone, or null while rendering on the server. */
export function useToday(): string | null {
  return useSyncExternalStore(subscribeNever, todaySnapshot, () => null);
}
