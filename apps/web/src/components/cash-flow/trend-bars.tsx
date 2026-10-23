"use client";

import { formatCents, formatCentsCompact, formatPercent, type TrendBucket, yearBoundaries } from "@budget/core";
import { type RefObject, useMemo } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, type TooltipContentProps, XAxis, YAxis } from "recharts";

import { ClientOnly, DataTable, Legend, TooltipFrame, useLabelCapacity } from "@/components/reports/chart-parts";

import { catColor } from "./report-controls";

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };

type Stack = { key: string; name: string };
type Datum = TrendBucket & Record<string, unknown> & { expenseNeg: number; netDone: number | null; netPartial: number | null };

function toData(buckets: readonly TrendBucket[], stacks: readonly Stack[]): Datum[] {
  const partialAt = buckets.findIndex((b) => b.partial);
  return buckets.map((bucket, i) => {
    const datum: Record<string, unknown> = {
      ...bucket,
      expenseNeg: -bucket.spentCents,
      netDone: bucket.partial ? null : bucket.netCents,
      netPartial: partialAt >= 0 && (i === partialAt || i === partialAt - 1) ? bucket.netCents : null,
    };
    stacks.forEach((stack, s) => {
      datum[`i${s}`] = bucket.stacks[stack.key]?.income ?? 0;
      datum[`e${s}`] = -(bucket.stacks[stack.key]?.spent ?? 0);
    });
    return datum as Datum;
  });
}

function TrendTooltip({ active, payload }: TooltipContentProps) {
  const bucket = payload?.[0]?.payload as Datum | undefined;
  if (!active || !bucket) return null;
  return (
    <TooltipFrame
      title={bucket.label}
      rows={[
        { label: "Income", value: formatCents(bucket.incomeCents), className: "bg-viz-income" },
        { label: "Expenses", value: formatCents(bucket.spentCents), className: "bg-viz-spending" },
        { label: "Net income", value: formatCents(bucket.netCents), className: "bg-foreground" },
        { label: "Savings rate", value: bucket.savingsRate === null ? "No income" : formatPercent(bucket.savingsRate) },
      ]}
    />
  );
}

/**
 * Income above zero and expenses below it per bucket, a white net line (dashed into the unfinished bucket) and a dotted
 * zero line. Stacked splits each bar by category or group (income stacks above, expense stacks below; the legend names
 * the stacks, and the table view has every number).
 */
export function TrendBars({
  buckets,
  stacks,
  stacked,
  containerRef,
}: {
  buckets: readonly TrendBucket[];
  stacks: readonly Stack[];
  stacked: boolean;
  /** The element to capture for "Download PNG". */
  containerRef?: RefObject<HTMLDivElement | null>;
}) {
  const { ref, capacity } = useLabelCapacity();
  const data = useMemo(() => toData(buckets, stacks), [buckets, stacks]);
  const boundaries = useMemo(() => yearBoundaries(buckets), [buckets]);
  const ticks = useMemo(() => {
    const stride = Math.max(1, Math.ceil(data.length / Math.max(1, capacity)));
    return data.filter((_, i) => (data.length - 1 - i) % stride === 0).map((d) => d.key);
  }, [data, capacity]);

  return (
    <div ref={ref as never} className="flex flex-col gap-3">
      {stacked ? (
        <Legend items={stacks.map((stack, i) => ({ label: stack.name, color: catColor(i, stack.key === "other") }))} />
      ) : (
        <Legend
          items={[
            { label: "Income (above zero)", className: "bg-viz-income" },
            { label: "Expenses (below zero)", className: "bg-viz-spending" },
            { label: "Net income (line; dashed while unfinished)", className: "bg-foreground" },
          ]}
        />
      )}
      <ClientOnly height={300}>
        <div ref={containerRef} role="img" aria-label="Income, expenses and net income per period. The table view lists every value.">
          <ResponsiveContainer width="100%" height={300} initialDimension={{ width: 600, height: 300 }}>
            <ComposedChart data={data} stackOffset="sign" margin={{ top: 24, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="key" tick={tick} tickLine={false} axisLine={false} interval={0} ticks={ticks} tickFormatter={(key: string) => data.find((d) => d.key === key)?.axisLabel ?? key} />
              <YAxis tick={tick} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => formatCentsCompact(v)} />
              <Tooltip content={TrendTooltip} cursor={{ fill: "var(--muted)", opacity: 0.5 }} />
              {boundaries.flatMap(({ index, year }, i) => {
                const roomAfter = (boundaries[i + 1]?.index ?? data.length) - index >= 3;
                const here = data[index]!;
                return roomAfter ? [<ReferenceLine key={`y-${year}`} x={here.key} stroke="transparent" label={{ value: `${year} â†’`, position: "insideTopLeft", fill: "var(--muted-foreground)", fontSize: 11, offset: 4 }} />] : [];
              })}
              <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeDasharray="2 4" />
              {stacked ? (
                <>
                  {stacks.map((stack, s) => (
                    <Bar key={`i${s}`} dataKey={`i${s}`} name={`${stack.name} (income)`} stackId="flow" fill={catColor(s, stack.key === "other")} stroke="var(--card)" strokeWidth={1} maxBarSize={32} isAnimationActive={false} />
                  ))}
                  {stacks.map((stack, s) => (
                    <Bar key={`e${s}`} dataKey={`e${s}`} name={`${stack.name} (expenses)`} stackId="flow" fill={catColor(s, stack.key === "other")} stroke="var(--card)" strokeWidth={1} maxBarSize={32} isAnimationActive={false} />
                  ))}
                </>
              ) : (
                <>
                  <Bar dataKey="incomeCents" name="Income" stackId="flow" fill="var(--viz-income)" maxBarSize={32} isAnimationActive={false} />
                  <Bar dataKey="expenseNeg" name="Expenses" stackId="flow" fill="var(--viz-spending)" maxBarSize={32} isAnimationActive={false} />
                </>
              )}
              <Line dataKey="netDone" name="Net income" type="linear" stroke="var(--foreground)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
              <Line dataKey="netPartial" name="Net income (unfinished)" type="linear" stroke="var(--foreground)" strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} legendType="none" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ClientOnly>
    </div>
  );
}

export function TrendTable({ buckets }: { buckets: readonly TrendBucket[] }) {
  return (
    <DataTable
      caption="Income, expenses, net income and savings rate for each period"
      columns={[{ header: "Period" }, { header: "Income", numeric: true }, { header: "Expenses", numeric: true }, { header: "Net income", numeric: true }, { header: "Savings rate", numeric: true }]}
      rows={buckets.map((b) => [b.partial ? `${b.label} (so far)` : b.label, formatCents(b.incomeCents), formatCents(b.spentCents), formatCents(b.netCents), b.savingsRate === null ? "No income" : formatPercent(b.savingsRate)])}
    />
  );
}
