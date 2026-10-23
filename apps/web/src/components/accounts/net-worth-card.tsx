"use client";

import type { RouterOutputs } from "@budget/api";
import {
  ACCOUNT_GROUPS,
  type AccountGroupKey,
  BREAKDOWN_PERIODS,
  type BreakdownPeriodId,
  formatCents,
  formatCentsCompact,
  formatDateString,
  formatMonth,
  formatMonthTick,
  labelledMonths,
  NET_WORTH_CHART_RANGES,
  type NetWorthChartRangeId,
  netWorthChange,
} from "@budget/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDownRightIcon, ArrowUpRightIcon } from "lucide-react";
import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";

import { ClientOnly, DataTable, EmptyChart, Legend, TooltipFrame, useLabelCapacity, ViewToggle } from "@/components/reports/chart-parts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

type PerformancePoint = RouterOutputs["report"]["netWorthPerformance"]["points"][number];
type BreakdownPoint = RouterOutputs["report"]["netWorthBreakdown"]["points"][number];

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };
const ringedDot = { r: 4, fill: "var(--viz-networth)", stroke: "var(--card)", strokeWidth: 2 };
const HEIGHT = 260;

/** Bars are drawn bottom to top in this order: assets above zero, then liabilities below it. */
const STACK: AccountGroupKey[] = ["real_estate", "cash", "investments", "other", "loans", "credit_cards", "other_liabilities"];
const LABEL = new Map(ACCOUNT_GROUPS.map((group) => [group.key, group.label]));
const COLOR: Record<AccountGroupKey, { var: string; className: string }> = {
  real_estate: { var: "var(--viz-real-estate)", className: "bg-viz-real-estate" },
  cash: { var: "var(--viz-cash)", className: "bg-viz-cash" },
  investments: { var: "var(--viz-investments)", className: "bg-viz-investments" },
  other: { var: "var(--viz-muted)", className: "bg-viz-muted" },
  loans: { var: "var(--viz-loans)", className: "bg-viz-loans" },
  credit_cards: { var: "var(--viz-credit-cards)", className: "bg-viz-credit-cards" },
  other_liabilities: { var: "var(--viz-other-liabilities)", className: "bg-viz-other-liabilities" },
};

const shortDate = (date: string) => formatDateString(date).replace(/,? \d{4}$/, "");
const keyLabel = (key: string) => (key.length === 10 ? formatDateString(key) : formatMonth(key));

type View = "performance" | "breakdown";

/**
 * Net worth at the top of the Accounts page. Performance: net worth over a chosen range. Breakdown: stacked bars of
 * each group per month, quarter or year with the net worth line over them. `accountIds` limits both to the accounts
 * chosen in the page's filter.
 */
export function NetWorthCard({ accountIds }: { accountIds?: string[] }) {
  const trpc = useTRPC();
  const [view, setView] = useState<View>("performance");
  const [display, setDisplay] = useState<"chart" | "table">("chart");
  const [range, setRange] = useState<NetWorthChartRangeId>("1m");
  const [period, setPeriod] = useState<BreakdownPeriodId>("monthly");

  const performance = useQuery({
    ...trpc.report.netWorthPerformance.queryOptions({ range, accountIds }),
    enabled: view === "performance",
    placeholderData: keepPreviousData,
  });
  const breakdown = useQuery({
    ...trpc.report.netWorthBreakdown.queryOptions({ period, accountIds }),
    enabled: view === "breakdown",
    placeholderData: keepPreviousData,
  });
  const active = view === "performance" ? performance : breakdown;

  // Header: the current total and how it changed (over the range, or since the previous period's end).
  let total: number | null = null;
  let change: { changeCents: number; percent: number | null; phrase: string } | null = null;
  if (view === "performance" && performance.data) {
    total = performance.data.currentCents;
    change = { ...performance.data, phrase: NET_WORTH_CHART_RANGES.find((r) => r.id === range)!.phrase };
  } else if (view === "breakdown" && breakdown.data) {
    const points = breakdown.data.points;
    const last = points.at(-1);
    const previous = points.at(-2);
    total = last?.netWorthCents ?? 0;
    if (last && previous) change = { ...netWorthChange(previous.netWorthCents, last.netWorthCents), phrase: `since ${previous.label}` };
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle>Net worth</CardTitle>
          <CardDescription className="flex flex-col gap-0.5">
            {total === null ? (
              <Skeleton className="h-8 w-40" />
            ) : (
              <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">{formatCents(total)}</span>
            )}
            {change && <ChangeText {...change} />}
          </CardDescription>
        </div>
        <ViewToggle view={display} onChange={setDisplay} />
      </CardHeader>
      <CardContent className={cn("flex flex-col gap-3 transition-opacity", active.isPlaceholderData && "opacity-60")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Net worth view" className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5">
            {(["performance", "breakdown"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                onClick={() => setView(value)}
                className={cn(
                  "h-8 rounded-md px-3 text-sm font-medium capitalize transition-colors",
                  view === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {value}
              </button>
            ))}
          </div>
          {view === "performance" ? (
            <MenuSelect
              label="Range"
              value={range}
              onChange={(value) => setRange(value as NetWorthChartRangeId)}
              items={NET_WORTH_CHART_RANGES.map((r) => ({ value: r.id, label: r.label }))}
            />
          ) : (
            <MenuSelect
              label="Period"
              value={period}
              onChange={(value) => setPeriod(value as BreakdownPeriodId)}
              items={BREAKDOWN_PERIODS.map((p) => ({ value: p.id, label: p.label }))}
            />
          )}
        </div>

        {active.isError ? (
          <EmptyChart>Couldn&apos;t load the net worth chart.</EmptyChart>
        ) : view === "performance" ? (
          !performance.data ? (
            <Skeleton style={{ height: HEIGHT }} className="w-full" />
          ) : display === "chart" ? (
            <PerformanceChart points={performance.data.points} />
          ) : (
            <PerformanceTable points={performance.data.points} />
          )
        ) : !breakdown.data ? (
          <Skeleton style={{ height: HEIGHT }} className="w-full" />
        ) : display === "chart" ? (
          <BreakdownChart points={breakdown.data.points} />
        ) : (
          <BreakdownTable points={breakdown.data.points} />
        )}
      </CardContent>
    </Card>
  );
}

function MenuSelect({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  items: { value: string; label: string }[];
}) {
  return (
    <Select items={items} value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger aria-label={label} className="min-w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ChangeText({ changeCents, percent, phrase }: { changeCents: number; percent: number | null; phrase: string }) {
  if (changeCents === 0) return <span className="text-xs text-muted-foreground">No change {phrase}</span>;
  const up = changeCents > 0;
  const Arrow = up ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums">
      <span className={cn("flex items-center gap-1", up ? "text-success" : "text-red-700 dark:text-red-400")}>
        <Arrow className="size-3.5" aria-hidden />
        {up ? "+" : "−"}
        {formatCents(Math.abs(changeCents))}
        {percent !== null && ` (${up ? "+" : "−"}${Math.abs(percent)}%)`}
      </span>
      <span className="text-muted-foreground">{phrase}</span>
    </span>
  );
}

// ---------- Performance ----------

function PerformanceTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as PerformancePoint | undefined;
  if (!active || !point) return null;
  return (
    <TooltipFrame
      title={keyLabel(point.key)}
      rows={[
        { label: "Net worth", value: formatCents(point.netWorthCents), className: "bg-viz-networth" },
        { label: "Assets", value: formatCents(point.assetsCents) },
        { label: "Liabilities", value: formatCents(point.liabilitiesCents) },
      ]}
    />
  );
}

function PerformanceChart({ points }: { points: PerformancePoint[] }) {
  const { ref, capacity } = useLabelCapacity();
  if (points.length === 0) return <EmptyChart>No data for this range yet.</EmptyChart>;
  const keys = points.map((p) => p.key);
  const ticks = labelledMonths(keys, capacity);
  const last = points[points.length - 1]!;
  return (
    <ClientOnly height={HEIGHT}>
      <div ref={ref} role="group" aria-label="Net worth over the chosen range. The table view lists every value.">
        <ResponsiveContainer width="100%" height={HEIGHT} initialDimension={{ width: 600, height: HEIGHT }}>
          <AreaChart data={points} margin={{ top: 12, right: 24, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="key"
              tick={tick}
              tickLine={false}
              axisLine={false}
              ticks={ticks}
              interval={0}
              tickFormatter={(key: string, i: number) => (key.length === 10 ? shortDate(key) : formatMonthTick(key, i))}
            />
            <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => formatCentsCompact(v)} domain={["auto", "auto"]} />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip content={PerformanceTooltip} cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }} />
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
            <ReferenceDot x={last.key} y={last.netWorthCents} ifOverflow="visible" {...ringedDot} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

function PerformanceTable({ points }: { points: PerformancePoint[] }) {
  return (
    <DataTable
      caption="Net worth for each day or month in the chosen range"
      columns={[{ header: "Date" }, { header: "Assets", numeric: true }, { header: "Liabilities", numeric: true }, { header: "Net worth", numeric: true }]}
      rows={points.map((p) => [keyLabel(p.key), formatCents(p.assetsCents), formatCents(p.liabilitiesCents), formatCents(p.netWorthCents)])}
    />
  );
}

// ---------- Breakdown ----------

function BreakdownTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as BreakdownPoint | undefined;
  if (!active || !point) return null;
  return (
    <TooltipFrame
      title={point.partial ? `${point.label} (so far)` : point.label}
      rows={[
        { label: "Net worth", value: formatCents(point.netWorthCents), className: "bg-foreground" },
        ...STACK.filter((key) => point.groups[key] !== 0).map((key) => ({
          label: LABEL.get(key)!,
          value: formatCents(point.groups[key]),
          className: COLOR[key].className,
        })),
      ]}
    />
  );
}

function BreakdownChart({ points }: { points: BreakdownPoint[] }) {
  const { ref, capacity } = useLabelCapacity();
  if (points.length === 0) return <EmptyChart>No data for this period yet.</EmptyChart>;

  // The net worth line is solid through the finished periods and dashed for the unfinished last one.
  const partial = points[points.length - 1]!.partial;
  const rows = points.map((point, i) => ({
    ...point,
    ...point.groups,
    netSolid: partial && i === points.length - 1 ? null : point.netWorthCents,
    netDashed: partial && i >= points.length - 2 ? point.netWorthCents : null,
  }));
  const labels = labelledMonths(points.map((p) => p.label), capacity);
  const used = STACK.filter((key) => points.some((p) => p.groups[key] !== 0));

  return (
    <div className="flex flex-col gap-3">
      <Legend
        items={[
          ...used.map((key) => ({ label: LABEL.get(key)!, className: COLOR[key].className })),
          { label: partial ? "Net worth (dashed: current period so far)" : "Net worth", className: "bg-foreground" },
        ]}
      />
      <ClientOnly height={HEIGHT}>
        <div ref={ref} role="group" aria-label="Assets above zero and liabilities below, by group, with the net worth line. The table view lists every value.">
          <ResponsiveContainer width="100%" height={HEIGHT} initialDimension={{ width: 600, height: HEIGHT }}>
            <ComposedChart data={rows} stackOffset="sign" margin={{ top: 12, right: 24, left: 0, bottom: 0 }} barCategoryGap="25%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} ticks={labels} interval={0} />
              <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => formatCentsCompact(v)} />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Tooltip content={BreakdownTooltip} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
              {STACK.map((key) => (
                <Bar key={key} dataKey={key} name={LABEL.get(key)} stackId="nw" fill={COLOR[key].var} maxBarSize={36} isAnimationActive={false} />
              ))}
              <Line type="linear" dataKey="netSolid" stroke="var(--foreground)" strokeWidth={2} dot={{ r: 3, fill: "var(--foreground)", stroke: "var(--card)" }} activeDot={false} isAnimationActive={false} />
              <Line
                type="linear"
                dataKey="netDashed"
                stroke="var(--foreground)"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={{ r: 3, fill: "var(--card)", stroke: "var(--foreground)", strokeWidth: 2 }}
                activeDot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ClientOnly>
    </div>
  );
}

function BreakdownTable({ points }: { points: BreakdownPoint[] }) {
  const used = STACK.filter((key) => points.some((p) => p.groups[key] !== 0));
  return (
    <DataTable
      caption="Each group's balance and net worth at the end of each period"
      columns={[{ header: "Period" }, ...used.map((key) => ({ header: LABEL.get(key)!, numeric: true })), { header: "Net worth", numeric: true }]}
      rows={points.map((p) => [
        p.partial ? `${p.label} (so far)` : p.label,
        ...used.map((key) => formatCents(p.groups[key])),
        formatCents(p.netWorthCents),
      ])}
    />
  );
}
