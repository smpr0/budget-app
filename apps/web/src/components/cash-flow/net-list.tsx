"use client";

import { type FlowGroupBy, type FlowItem, flowAsText, formatCents, formatPercent } from "@budget/core";
import Link from "next/link";
import { useState } from "react";

import { cn } from "@/lib/utils";

import { drillHref } from "./drill-links";

const COLLAPSED_ROWS = 12;

/**
 * Spending (or income) as horizontal bars, biggest first, with the amount and its share of the total. An item whose
 * refunds outweigh its purchases is kept, last, in green as "+$6.70 (-0.6%)", never hidden.
 */
export function NetList({ items, by, side }: { items: readonly FlowItem[]; by: FlowGroupBy; side: "expense" | "income" }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? items : items.slice(0, COLLAPSED_ROWS);
  const max = Math.max(0, ...items.map((item) => item.cents));
  if (items.length === 0) return <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Nothing in this range.</p>;

  return (
    <div>
      <ul className="flex flex-col gap-1.5">
        {shown.map((item) => {
          const negative = item.cents < 0;
          return (
            <li key={item.key || item.name}>
              <Link
                href={drillHref(by, item.key)}
                className="relative flex min-h-9 items-center justify-between gap-3 overflow-hidden rounded-md px-3 py-1.5 text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {!negative && max > 0 && (
                  <span
                    aria-hidden
                    className={cn("absolute inset-y-0 left-0 rounded-md opacity-25", side === "income" ? "bg-viz-income" : "bg-viz-spending")}
                    style={{ width: `${Math.max(1, (item.cents / max) * 100)}%` }}
                  />
                )}
                <span className="relative min-w-0 truncate font-medium">{item.name}</span>
                <span className={cn("relative shrink-0 tabular-nums", negative && "text-emerald-600 dark:text-emerald-400")}>
                  {negative ? `+${formatCents(-item.cents)}` : formatCents(item.cents)} <span className={negative ? "" : "text-muted-foreground"}>({formatPercent(item.share)})</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {items.length > COLLAPSED_ROWS && (
        <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-2 text-sm text-muted-foreground underline-offset-4 hover:underline">
          {showAll ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

/** Plain text of a net list, for "Copy values". Refunds print as a positive amount with a plus sign. */
export function netAsText(title: string, items: readonly FlowItem[]): string {
  return flowAsText(title, items.map((item) => ({ name: item.name, cents: item.cents, share: item.share })), (cents) => (cents < 0 ? `+${formatCents(-cents)}` : formatCents(cents)));
}
