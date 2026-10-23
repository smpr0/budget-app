"use client";

import type { RouterOutputs } from "@budget/api";
import { formatDateString } from "@budget/core";

import { cn } from "@/lib/utils";

export type MonthData = RouterOutputs["recurring"]["month"];
export type MonthRowData = MonthData["rows"][number];

/** "Oct 24" for a date in the shown year, "Oct 24, 2027" otherwise. */
export function shortDate(date: string, today: string): string {
  const text = formatDateString(date);
  return date.slice(0, 4) === today.slice(0, 4) ? text.replace(/, \d{4}$/, "") : text;
}

/** A round placeholder for a merchant logo: its first letter. */
export function MerchantAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground", className)}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Columns shared by the header and rows of the Monthly and All recurring tables; the table scrolls inside its card on phones. */
export const MONTH_COLUMNS = "relative grid min-w-[56rem] grid-cols-[minmax(12rem,2.4fr)_minmax(9rem,1.4fr)_minmax(10rem,1.6fr)_minmax(9rem,1.4fr)_6.5rem_2.5rem] items-center gap-3 px-4";
