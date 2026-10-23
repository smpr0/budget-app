"use client";

import { type FlowGroupBy, type FlowItem, formatCents, formatPercent, foldPie } from "@budget/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip, type TooltipContentProps } from "recharts";

import { ClientOnly, TooltipFrame } from "@/components/reports/chart-parts";

import { drillHref } from "./drill-links";
import { catColor } from "./report-controls";

const COLLAPSED = 12;

function PieTooltip({ active, payload }: TooltipContentProps) {
  const slice = payload?.[0]?.payload as { name: string; cents: number; share: number } | undefined;
  if (!active || !slice) return null;
  return <TooltipFrame title={slice.name} rows={[{ label: "Amount", value: formatCents(slice.cents) }, { label: "Share", value: formatPercent(slice.share) }]} />;
}

/**
 * A donut with the total in the middle and a legend grid of names, amounts and shares (so no value lives only in a
 * colour). The legend shows the top 12 with the rest folded into "Everything else" until "Show all" is pressed.
 */
export function PieBreakdown({ items, by, totalCents, noun }: { items: readonly FlowItem[]; by: FlowGroupBy; totalCents: number; noun: string }) {
  const router = useRouter();
  const [showAll, setShowAll] = useState(false);
  const slices = useMemo(() => foldPie(items, showAll ? items.length + 1 : COLLAPSED), [items, showAll]);
  const refunded = items.filter((item) => item.cents < 0);

  if (slices.length === 0) return <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Nothing in this range.</p>;

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center">
      <div className="relative mx-auto h-64 w-64 shrink-0">
        <ClientOnly height={256}>
          <div role="img" aria-label={`Pie chart of ${noun}. The list beside it gives every amount.`} className="h-full w-full">
            <ResponsiveContainer width="100%" height={256} initialDimension={{ width: 256, height: 256 }}>
              <PieChart>
                <Tooltip content={PieTooltip} />
                <Pie
                  data={slices}
                  dataKey="cents"
                  nameKey="name"
                  innerRadius={78}
                  outerRadius={120}
                  stroke="var(--card)"
                  strokeWidth={2}
                  isAnimationActive={false}
                  onClick={(slice) => {
                    const key = (slice as unknown as { key: string; other?: boolean }).key;
                    if (key !== "everything-else") router.push(drillHref(by, key === "" ? "" : key));
                  }}
                >
                  {slices.map((slice, i) => (
                    <Cell key={slice.key} fill={catColor(i, slice.other)} className="cursor-pointer" />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </ClientOnly>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-semibold tabular-nums">{formatCents(totalCents)}</span>
          <span className="text-xs text-muted-foreground">Total {noun}</span>
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {slices.map((slice, i) => {
            const row = (
              <>
                <span aria-hidden className="size-3 shrink-0 rounded-[3px]" style={{ background: catColor(i, slice.other) }} />
                <span className="min-w-0 flex-1 truncate">{slice.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatCents(slice.cents)} ({formatPercent(slice.share)})</span>
              </>
            );
            return (
              <li key={slice.key}>
                {slice.other ? (
                  <div className="flex items-center gap-2 py-1 text-sm">{row}</div>
                ) : (
                  <Link href={drillHref(by, slice.key)} className="flex items-center gap-2 rounded-md py-1 text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
                    {row}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
        {items.filter((item) => item.cents > 0).length > COLLAPSED && (
          <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-2 text-sm text-muted-foreground underline-offset-4 hover:underline">
            {showAll ? "Show fewer" : "Show all categories"}
          </button>
        )}
        {refunded.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Not in the pie (refunds outweigh purchases): {refunded.map((item) => `${item.name} +${formatCents(-item.cents)}`).join(", ")}.
          </p>
        )}
      </div>
    </div>
  );
}
