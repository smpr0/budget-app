"use client";

import type { RouterOutputs } from "@budget/api";
import { formatCents, formatCentsCompact, labelledMonths } from "@budget/core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";

import { formatMonth } from "@/components/budget/month";

import { ClientOnly, DataTable, Legend, TooltipFrame, useLabelCapacity } from "./chart-parts";
import { formatMonthShort, formatMonthTick } from "./format";

export type CashFlowPoint = RouterOutputs["report"]["cashFlow"]["points"][number];

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };

export const cashFlowLegend = (
  <Legend
    items={[
      { label: "Money in", className: "bg-viz-income" },
      { label: "Money out", className: "bg-viz-spending" },
    ]}
  />
);

function CashFlowTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as CashFlowPoint | undefined;
  if (!active || !point) return null;
  return (
    <TooltipFrame
      title={formatMonth(point.month)}
      rows={[
        { label: "Money in", value: formatCents(point.incomeCents), className: "bg-viz-income" },
        { label: "Money out", value: formatCents(point.spentCents), className: "bg-viz-spending" },
        { label: "Net", value: formatCents(point.netCents) },
      ]}
    />
  );
}

/** Money in and money out per month as paired columns on one shared axis. */
export function CashFlowChart({ points }: { points: CashFlowPoint[] }) {
  const { ref, capacity } = useLabelCapacity();
  const ticks = labelledMonths(points.map((p) => p.month), capacity);
  return (
    <ClientOnly height={260}>
      <div ref={ref} role="group" aria-label="Money in and money out for each month. The table view lists every value.">
        <ResponsiveContainer width="100%" height={260} initialDimension={{ width: 600, height: 260 }}>
          <BarChart data={points} margin={{ top: 12, right: 12, left: 0, bottom: 0 }} barGap={2} barCategoryGap="25%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="month" tick={tick} tickLine={false} axisLine={false} ticks={ticks} interval={0} tickFormatter={formatMonthTick} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => formatCentsCompact(v)} />
            <Tooltip content={CashFlowTooltip} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
            <Bar dataKey="incomeCents" name="Money in" fill="var(--viz-income)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="spentCents" name="Money out" fill="var(--viz-spending)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

export function CashFlowTable({ points }: { points: CashFlowPoint[] }) {
  return (
    <DataTable
      caption="Money in, money out and the difference for each month"
      columns={[{ header: "Month" }, { header: "Money in", numeric: true }, { header: "Money out", numeric: true }, { header: "Net", numeric: true }]}
      rows={points.map((p) => [formatMonthShort(p.month), formatCents(p.incomeCents), formatCents(p.spentCents), formatCents(p.netCents)])}
    />
  );
}
