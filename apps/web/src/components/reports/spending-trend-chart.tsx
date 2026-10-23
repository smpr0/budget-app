"use client";

import type { RouterOutputs } from "@budget/api";
import { formatCents, formatCentsCompact } from "@budget/core";
import { Area, AreaChart, CartesianGrid, Line, ReferenceDot, ResponsiveContainer, Tooltip, type TooltipContentProps, XAxis, YAxis } from "recharts";

import { ClientOnly, DataTable, Legend, TooltipFrame } from "./chart-parts";

export type SpendingTrendPoint = RouterOutputs["dashboard"]["spendingTrend"]["points"][number];

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };
const ringedDot = { r: 4, fill: "var(--viz-spending)", stroke: "var(--card)", strokeWidth: 2 };

/** Day numbers to label on the x-axis: the 1st, then every fourth day, so labels never crowd on a phone. */
const dayTicks = (points: SpendingTrendPoint[]) => points.map((p) => p.day).filter((day) => (day - 1) % 4 === 0);

export const spendingTrendLegend = (
  <Legend
    items={[
      { label: "This month", className: "bg-viz-spending" },
      { label: "Last month", className: "bg-viz-muted" },
    ]}
  />
);

function TrendTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as SpendingTrendPoint | undefined;
  if (!active || !point) return null;
  const rows = [];
  if (point.thisMonthCents !== null) rows.push({ label: "This month", value: formatCents(point.thisMonthCents), className: "bg-viz-spending" });
  if (point.lastMonthCents !== null) rows.push({ label: "Last month", value: formatCents(point.lastMonthCents), className: "bg-viz-muted" });
  return <TooltipFrame title={`Day ${point.day}`} rows={rows} />;
}

/** Running total of spending by day of the month: this month in the spending color, last month in muted gray. */
export function SpendingTrendChart({ points }: { points: SpendingTrendPoint[] }) {
  // The latest day with a value for this month is "today".
  const latest = [...points].reverse().find((p) => p.thisMonthCents !== null);
  return (
    <ClientOnly height={240}>
      <div role="group" aria-label="Spending so far this month compared with last month, by day. The table view lists every value.">
        <ResponsiveContainer width="100%" height={240} initialDimension={{ width: 480, height: 240 }}>
          <AreaChart data={points} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="day" tick={tick} tickLine={false} axisLine={false} ticks={dayTicks(points)} interval={0} tickFormatter={(day: number) => `Day ${day}`} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => formatCentsCompact(v)} />
            <Tooltip content={TrendTooltip} cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }} />
            <Line type="linear" dataKey="lastMonthCents" stroke="var(--viz-muted)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
            <Area
              type="linear"
              dataKey="thisMonthCents"
              stroke="var(--viz-spending)"
              strokeWidth={2}
              fill="var(--viz-spending)"
              fillOpacity={0.15}
              dot={false}
              activeDot={ringedDot}
              isAnimationActive={false}
              connectNulls={false}
            />
            {latest && latest.thisMonthCents !== null && <ReferenceDot x={latest.day} y={latest.thisMonthCents} ifOverflow="visible" {...ringedDot} />}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

export function SpendingTrendTable({ points }: { points: SpendingTrendPoint[] }) {
  return (
    <DataTable
      caption="Total spent by the end of each day of the month, this month and last month"
      columns={[{ header: "Day" }, { header: "This month", numeric: true }, { header: "Last month", numeric: true }]}
      rows={points.map((p) => [String(p.day), p.thisMonthCents === null ? "—" : formatCents(p.thisMonthCents), p.lastMonthCents === null ? "—" : formatCents(p.lastMonthCents)])}
    />
  );
}
