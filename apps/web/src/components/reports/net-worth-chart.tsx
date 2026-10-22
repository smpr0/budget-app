"use client";

import type { RouterOutputs } from "@budget/api";
import { formatCents, formatCentsCompact, labelledMonths } from "@budget/core";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";

import { formatMonth } from "@/components/budget/month";

import { ClientOnly, DataTable, TooltipFrame, useLabelCapacity } from "./chart-parts";
import { formatMonthShort, formatMonthTick } from "./format";

export type NetWorthPoint = RouterOutputs["report"]["netWorth"]["points"][number];

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };
const ringedDot = { r: 4, fill: "var(--viz-networth)", stroke: "var(--card)", strokeWidth: 2 };

function NetWorthTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as NetWorthPoint | undefined;
  if (!active || !point) return null;
  return (
    <TooltipFrame
      title={formatMonth(point.month)}
      rows={[
        { label: "Net worth", value: formatCents(point.netWorthCents), className: "bg-viz-networth" },
        { label: "Assets", value: formatCents(point.assetsCents) },
        { label: "Liabilities", value: formatCents(point.liabilitiesCents) },
      ]}
    />
  );
}

/** One series (net worth at each month-end), so no legend: the card title names it. */
export function NetWorthChart({ points }: { points: NetWorthPoint[] }) {
  const last = points[points.length - 1];
  const { ref, capacity } = useLabelCapacity();
  const ticks = labelledMonths(points.map((p) => p.month), capacity);
  return (
    <ClientOnly height={260}>
      <div ref={ref} role="group" aria-label="Net worth at the end of each month. The table view lists every value.">
        <ResponsiveContainer width="100%" height={260} initialDimension={{ width: 600, height: 260 }}>
          <AreaChart data={points} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="month"
              tick={tick}
              tickLine={false}
              axisLine={false}
              ticks={ticks}
              interval={0}
              tickFormatter={formatMonthTick}
            />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => formatCentsCompact(v)} />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip content={NetWorthTooltip} cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }} />
            <Area
              type="linear"
              dataKey="netWorthCents"
              stroke="var(--viz-networth)"
              strokeWidth={2}
              fill="var(--viz-networth)"
              fillOpacity={0.1}
              dot={false}
              activeDot={ringedDot}
              isAnimationActive={false}
            />
            {last && <ReferenceDot x={last.month} y={last.netWorthCents} ifOverflow="visible" {...ringedDot} />}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

/** Tiny trend line for a stat tile: de-emphasis gray, with the current month in the accent. */
export function NetWorthSparkline({ points }: { points: NetWorthPoint[] }) {
  const last = points[points.length - 1];
  return (
    <ClientOnly height={44}>
      <div role="group" aria-label="Net worth trend over the last 12 months">
        <ResponsiveContainer width="100%" height={44} initialDimension={{ width: 240, height: 44 }}>
          <LineChart data={points} margin={{ top: 6, right: 6, left: 6, bottom: 6 }}>
            <XAxis dataKey="month" hide />
            <YAxis hide domain={["dataMin", "dataMax"]} />
            <Tooltip content={NetWorthTooltip} cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }} />
            <Line
              type="linear"
              dataKey="netWorthCents"
              stroke="var(--viz-muted)"
              strokeWidth={2}
              dot={false}
              activeDot={ringedDot}
              isAnimationActive={false}
            />
            {last && <ReferenceDot x={last.month} y={last.netWorthCents} ifOverflow="visible" {...ringedDot} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

export function NetWorthTable({ points }: { points: NetWorthPoint[] }) {
  return (
    <DataTable
      caption="Net worth at the end of each month"
      columns={[{ header: "Month" }, { header: "Assets", numeric: true }, { header: "Liabilities", numeric: true }, { header: "Net worth", numeric: true }]}
      rows={points.map((p) => [formatMonthShort(p.month), formatCents(p.assetsCents), formatCents(p.liabilitiesCents), formatCents(p.netWorthCents)])}
    />
  );
}
