"use client";

import type { RouterOutputs } from "@budget/api";
import { formatCents, formatCentsCompact, formatDateString, labelledMonths } from "@budget/core";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, type TooltipContentProps, XAxis, YAxis } from "recharts";

import { ClientOnly, DataTable, TooltipFrame, useLabelCapacity } from "./chart-parts";

export type NetWorthDayPoint = RouterOutputs["dashboard"]["netWorthTrend"]["points"][number];

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };
const ringedDot = { r: 4, fill: "var(--viz-networth)", stroke: "var(--card)", strokeWidth: 2 };

/** "Oct 4" for the axis (the year is left off: the range is at most a year). */
const dayLabel = (date: string) => formatDateString(date).replace(/, \d{4}$/, "");

function DayTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as NetWorthDayPoint | undefined;
  if (!active || !point) return null;
  return (
    <TooltipFrame
      title={formatDateString(point.date)}
      rows={[
        { label: "Net worth", value: formatCents(point.netWorthCents), className: "bg-viz-networth" },
        { label: "Assets", value: formatCents(point.assetsCents) },
        { label: "Liabilities", value: formatCents(point.liabilitiesCents) },
      ]}
    />
  );
}

/** One series (net worth at the end of each day), so no legend: the card title names it. */
export function NetWorthTrendChart({ points }: { points: NetWorthDayPoint[] }) {
  const last = points[points.length - 1];
  const { ref, capacity } = useLabelCapacity();
  // `labelledMonths` just spaces labels evenly counted back from the latest; it works for any list of labels.
  const ticks = labelledMonths(points.map((p) => p.date), Math.max(2, Math.floor(capacity * 0.8)));
  return (
    <ClientOnly height={240}>
      <div ref={ref} role="group" aria-label="Net worth at the end of each day. The table view lists every value.">
        <ResponsiveContainer width="100%" height={240} initialDimension={{ width: 480, height: 240 }}>
          <AreaChart data={points} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" tick={tick} tickLine={false} axisLine={false} ticks={ticks} interval={0} tickFormatter={dayLabel} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={56} domain={["auto", "auto"]} tickFormatter={(v: number) => formatCentsCompact(v)} />
            <Tooltip content={DayTooltip} cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }} />
            <Area
              type="linear"
              dataKey="netWorthCents"
              stroke="var(--viz-networth)"
              strokeWidth={2}
              fill="var(--viz-networth)"
              fillOpacity={0.1}
              baseValue="dataMin"
              dot={false}
              activeDot={ringedDot}
              isAnimationActive={false}
            />
            {last && <ReferenceDot x={last.date} y={last.netWorthCents} ifOverflow="visible" {...ringedDot} />}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

export function NetWorthTrendTable({ points }: { points: NetWorthDayPoint[] }) {
  return (
    <DataTable
      caption="Net worth at the end of each day"
      columns={[{ header: "Date" }, { header: "Assets", numeric: true }, { header: "Liabilities", numeric: true }, { header: "Net worth", numeric: true }]}
      rows={[...points].reverse().map((p) => [formatDateString(p.date), formatCents(p.assetsCents), formatCents(p.liabilitiesCents), formatCents(p.netWorthCents)])}
    />
  );
}
