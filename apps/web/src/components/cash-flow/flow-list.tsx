"use client";

import { type FlowCategory, type FlowGroupBy, type FlowRow, type FlowSide, flowAsText, formatCents, formatPercent, groupFlow } from "@budget/core";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { drillHref } from "./drill-links";
import { Segmented } from "./segmented";
import { ShareMenu } from "./share-menu";

const GROUPINGS = [
  { value: "category", label: "Category" },
  { value: "group", label: "Group" },
  { value: "merchant", label: "Merchant" },
] as const;

const COLLAPSED_ROWS = 10;

/**
 * One side of the selected period (income or expenses) as horizontal bars, biggest first, each with its amount and
 * share of the side's total. Bars are drawn against the biggest item, so the longest always fills the row.
 */
export function FlowList({
  title,
  side,
  rows,
  categories,
  flowPeriodLabel,
}: {
  title: string;
  side: FlowSide;
  rows: readonly FlowRow[];
  categories: readonly FlowCategory[];
  flowPeriodLabel: string;
}) {
  const [by, setBy] = useState<Extract<FlowGroupBy, "category" | "group" | "merchant">>("category");
  const [showAll, setShowAll] = useState(false);
  const items = useMemo(() => groupFlow(rows, categories, by, side), [rows, categories, by, side]);
  const shown = showAll ? items : items.slice(0, COLLAPSED_ROWS);
  const max = items[0]?.cents ?? 0;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>{title}</CardTitle>
        <div className="flex items-center gap-2">
          <Segmented label={`Group ${title.toLowerCase()} by`} value={by} options={GROUPINGS} onChange={setBy} />
          <ShareMenu text={() => flowAsText(`${title}, ${flowPeriodLabel} (by ${by})`, items, formatCents)} />
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
            No {side === "income" ? "income" : "expenses"} in this period.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {shown.map((item) => (
              <li key={item.key || item.name}>
                <Link
                  href={drillHref(by, item.key)}
                  className="relative flex min-h-9 items-center justify-between gap-3 overflow-hidden rounded-md px-3 py-1.5 text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                <span
                  aria-hidden
                  className={cn("absolute inset-y-0 left-0 rounded-md opacity-25", side === "income" ? "bg-viz-income" : "bg-viz-spending")}
                  style={{ width: `${max > 0 ? Math.max(1, (item.cents / max) * 100) : 0}%` }}
                />
                <span className="relative min-w-0 truncate font-medium">{item.name}</span>
                <span className="relative shrink-0 tabular-nums">
                  {formatCents(item.cents)} <span className="text-muted-foreground">({formatPercent(item.share)})</span>
                </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {items.length > COLLAPSED_ROWS && (
          <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-2 text-sm text-muted-foreground underline-offset-4 hover:underline">
            {showAll ? "Show fewer" : `Show all ${items.length}`}
          </button>
        )}
      </CardContent>
    </Card>
  );
}
