"use client";

import { type DrillPoint, type DrillSide, formatCents, formatCentsCompact, labelledMonths, yearBoundaries } from "@budget/core";
import { useMemo, type KeyboardEvent } from "react";
import { Bar, CartesianGrid, Cell, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, type TooltipContentProps, XAxis, YAxis } from "recharts";

import { ClientOnly, DataTable, Legend, TooltipFrame } from "@/components/reports/chart-parts";
import { cn } from "@/lib/utils";

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };

type Datum = DrillPoint & { belowNeg: number };

/** What the bars mean, in words, for the legend and tooltip. */
const WORDS: Record<DrillSide, { main: string; below: string }> = {
  expense: { main: "Spending", below: "Refunds and credits" },
  income: { main: "Income", below: "Reversals" },
};

export function drillLegend(side: DrillSide) {
  return (
    <Legend
      items={[
        { label: `${WORDS[side].main} (above zero)`, className: side === "expense" ? "bg-viz-spending" : "bg-viz-income" },
        { label: `${WORDS[side].below} (striped, below zero)`, className: "bg-viz-networth" },
        { label: "Average (dotted line)", className: "bg-foreground" },
      ]}
    />
  );
}

function DrillTooltip({ side }: { side: DrillSide }) {
  return function Content({ active, payload }: TooltipContentProps) {
    const point = payload?.[0]?.payload as Datum | undefined;
    if (!active || !point) return null;
    return (
      <TooltipFrame
        title={point.label}
        rows={[
          { label: WORDS[side].main, value: formatCents(point.mainCents), className: side === "expense" ? "bg-viz-spending" : "bg-viz-income" },
          ...(point.belowCents > 0 ? [{ label: WORDS[side].below, value: formatCents(point.belowCents), className: "bg-viz-networth" }] : []),
        ]}
      />
    );
  };
}

/**
 * One category's (group's, merchant's) total per bucket: spending as bars, credits striped below the line, a dotted
 * line at the average. Click a bar or use the arrow keys to select a bucket; the selected bar is outlined.
 */
export function DrillChart({
  points,
  side,
  averageCents,
  selectedKey,
  onSelect,
}: {
  points: readonly DrillPoint[];
  side: DrillSide;
  averageCents: number | null;
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  const data = useMemo<Datum[]>(() => points.map((p) => ({ ...p, belowNeg: -p.belowCents })), [points]);
  const boundaries = useMemo(() => yearBoundaries(points), [points]);
  const ticks = useMemo(() => labelledMonths(points.map((p) => p.key), 12), [points]);
  const main = side === "expense" ? "var(--viz-spending)" : "var(--viz-income)";
  const Tip = useMemo(() => DrillTooltip({ side }), [side]);

  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = data.findIndex((d) => d.key === selectedKey);
    const next = data[Math.min(data.length - 1, Math.max(0, (index < 0 ? data.length - 1 : index) + step))];
    if (next) onSelect(next.key);
  }

  return (
    <ClientOnly height={240}>
      <div
        tabIndex={0}
        role="group"
        aria-label="Totals for each period. Use the left and right arrow keys to choose a period. The table view lists every value."
        onKeyDown={onKeyDown}
        className={cn("rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50", "[&_.recharts-wrapper]:cursor-pointer")}
      >
        <ResponsiveContainer width="100%" height={240} initialDimension={{ width: 600, height: 240 }}>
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
            <defs>
              <pattern id="credit-stripes" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="var(--viz-networth)" />
                <rect width="3" height="6" fill="var(--card)" fillOpacity="0.6" />
              </pattern>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="key" tick={tick} tickLine={false} axisLine={false} interval={0} ticks={ticks} tickFormatter={(key: string) => data.find((d) => d.key === key)?.axisLabel ?? key} />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => formatCentsCompact(v)} />
            <Tooltip content={Tip} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
            {boundaries.flatMap(({ index, year }, i) => {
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
            {averageCents !== null && (
              <ReferenceLine y={averageCents} stroke="var(--foreground)" strokeDasharray="2 4" strokeWidth={1.5} label={{ value: `Avg ${formatCentsCompact(averageCents)}`, position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 11 }} />
            )}
            <Bar dataKey="mainCents" name={WORDS[side].main} stackId="flow" maxBarSize={28} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.key} fill={main} fillOpacity={d.key === selectedKey ? 1 : 0.55} stroke={d.key === selectedKey ? "var(--foreground)" : "none"} strokeWidth={2} />
              ))}
            </Bar>
            <Bar dataKey="belowNeg" name={WORDS[side].below} stackId="flow" maxBarSize={28} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.key} fill="url(#credit-stripes)" fillOpacity={d.key === selectedKey ? 1 : 0.7} stroke={d.key === selectedKey ? "var(--foreground)" : "none"} strokeWidth={2} />
              ))}
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

/** Table twin; each row has a Select button, so the table works with a keyboard and screen reader too. */
export function DrillTable({
  points,
  side,
  selectedKey,
  onSelect,
}: {
  points: readonly DrillPoint[];
  side: DrillSide;
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  return (
    <DataTable
      caption={`${WORDS[side].main} and ${WORDS[side].below.toLowerCase()} for each period. The Select column chooses the period shown below.`}
      columns={[{ header: "Period" }, { header: WORDS[side].main, numeric: true }, { header: WORDS[side].below, numeric: true }, { header: "Select" }]}
      rows={points.map((p) => [p.partial ? `${p.label} (so far)` : p.label, formatCents(p.mainCents), formatCents(p.belowCents), ""])}
      renderCell={(row, column) =>
        column === 3 ? (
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
