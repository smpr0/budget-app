"use client";

import { type PeriodPoint, formatCents, formatCentsCompact, formatPercent, yearBoundaries } from "@budget/core";
import { useMemo, type KeyboardEvent } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";

import { ClientOnly, DataTable, Legend, TooltipFrame } from "@/components/reports/chart-parts";
import { cn } from "@/lib/utils";

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };

type Datum = PeriodPoint & {
  /** Expenses below the axis. */
  expenseBelow: number;
  /** The net line is split in two series so the segment into the unfinished period can be dashed. */
  netDone: number | null;
  netPartial: number | null;
};

function toData(points: readonly PeriodPoint[]): Datum[] {
  const partialAt = points.findIndex((p) => p.partial);
  return points.map((point, i) => ({
    ...point,
    expenseBelow: -point.spentCents,
    netDone: point.partial ? null : point.savingsCents,
    // The dashed segment runs from the last finished period to the unfinished one.
    netPartial: partialAt >= 0 && (i === partialAt || i === partialAt - 1) ? point.savingsCents : null,
  }));
}

export const periodLegend = (
  <Legend
    items={[
      { label: "Income (above zero)", className: "bg-viz-income" },
      { label: "Expenses (below zero)", className: "bg-viz-spending" },
      { label: "Net savings (line; dashed while the period is unfinished)", className: "bg-foreground" },
    ]}
  />
);

function PeriodTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as Datum | undefined;
  if (!active || !point) return null;
  return (
    <TooltipFrame
      title={point.label}
      rows={[
        { label: "Income", value: formatCents(point.incomeCents), className: "bg-viz-income" },
        { label: "Expenses", value: formatCents(point.spentCents), className: "bg-viz-spending" },
        { label: "Savings", value: formatCents(point.savingsCents), className: "bg-foreground" },
        { label: "Savings rate", value: point.savingsRate === null ? "No income" : formatPercent(point.savingsRate) },
      ]}
    />
  );
}

/**
 * Income above zero and expenses below it for each period, with a line for net savings. Click a bar (or use the arrow
 * keys) to select that period. The selected bar keeps full colour and an outline; the others are dimmed.
 */
export function PeriodChart({
  points,
  selectedKey,
  onSelect,
}: {
  points: readonly PeriodPoint[];
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  const data = useMemo(() => toData(points), [points]);
  const boundaries = useMemo(() => yearBoundaries(points), [points]);

  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = data.findIndex((d) => d.key === selectedKey);
    const next = data[Math.min(data.length - 1, Math.max(0, (index < 0 ? data.length - 1 : index) + step))];
    if (next) onSelect(next.key);
  }

  return (
    <ClientOnly height={260}>
      <div
        tabIndex={0}
        role="group"
        aria-label="Income, expenses and net savings for each period. Use the left and right arrow keys to choose a period. The table view lists every value."
        onKeyDown={onKeyDown}
        className={cn("rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50", "[&_.recharts-wrapper]:cursor-pointer")}
      >
        <ResponsiveContainer width="100%" height={260} initialDimension={{ width: 600, height: 260 }}>
          <ComposedChart
            data={data}
            stackOffset="sign"
            margin={{ top: 24, right: 8, left: 0, bottom: 0 }}
            onClick={(state) => {
              if (state?.activeIndex == null) return;
              const datum = data[Number(state.activeIndex)];
              if (datum) onSelect(datum.key);
            }}
          >
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="key" tick={tick} tickLine={false} axisLine={false} interval={0} tickFormatter={(key: string) => data.find((d) => d.key === key)?.axisLabel ?? key} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => formatCentsCompact(v)} />
            <Tooltip content={PeriodTooltip} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
            {boundaries.flatMap(({ index, year }, i) => {
              // A label needs about three bars of room; a one- or two-bar sliver of a year goes unlabelled.
              const roomAfter = (boundaries[i + 1]?.index ?? data.length) - index >= 3;
              const roomBefore = i > 0 && index - boundaries[i - 1]!.index >= 3;
              const here = data[index]!;
              const before = data[index - 1];
              return [
                ...(roomAfter ? [<ReferenceLine key={`y-${year}`} x={here.key} stroke="transparent" label={{ value: `${year} →`, position: "insideTopLeft", fill: "var(--muted-foreground)", fontSize: 11, offset: 4 }} />] : []),
                ...(before && roomBefore
                  ? [<ReferenceLine key={`p-${year}`} x={before.key} stroke="transparent" label={{ value: `← ${before.year}`, position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 11, offset: 4 }} />]
                  : []),
              ];
            })}
            <ReferenceLine y={0} stroke="var(--border)" />
            <Bar dataKey="incomeCents" name="Income" stackId="flow" maxBarSize={28} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.key} fill="var(--viz-income)" fillOpacity={d.key === selectedKey ? 1 : 0.55} stroke={d.key === selectedKey ? "var(--foreground)" : "none"} strokeWidth={2} />
              ))}
            </Bar>
            <Bar dataKey="expenseBelow" name="Expenses" stackId="flow" maxBarSize={28} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.key} fill="var(--viz-spending)" fillOpacity={d.key === selectedKey ? 1 : 0.55} stroke={d.key === selectedKey ? "var(--foreground)" : "none"} strokeWidth={2} />
              ))}
            </Bar>
            <Line dataKey="netDone" name="Net savings" type="linear" stroke="var(--foreground)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
            <Line dataKey="netPartial" name="Net savings (unfinished period)" type="linear" stroke="var(--foreground)" strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} legendType="none" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

/** Table twin. Each row has a button that selects the period, so the table works with a keyboard and screen reader too. */
export function PeriodTable({
  points,
  selectedKey,
  onSelect,
}: {
  points: readonly PeriodPoint[];
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  return (
    <DataTable
      caption="Income, expenses, savings and savings rate for each period. The Select column chooses the period shown below."
      columns={[{ header: "Period" }, { header: "Income", numeric: true }, { header: "Expenses", numeric: true }, { header: "Savings", numeric: true }, { header: "Rate", numeric: true }, { header: "Select" }]}
      rows={points.map((p) => [
        p.partial ? `${p.label} (so far)` : p.label,
        formatCents(p.incomeCents),
        formatCents(p.spentCents),
        formatCents(p.savingsCents),
        p.savingsRate === null ? "No income" : formatPercent(p.savingsRate),
        p.key === selectedKey ? "Selected" : "",
      ])}
      renderCell={(row, column) =>
        column === 5 ? (
          <button
            type="button"
            aria-pressed={points[row]!.key === selectedKey}
            onClick={() => onSelect(points[row]!.key)}
            className="rounded-md border px-2 py-0.5 text-xs font-medium hover:bg-muted aria-pressed:bg-muted"
          >
            {points[row]!.key === selectedKey ? "Selected" : "Select"}
          </button>
        ) : undefined
      }
    />
  );
}
