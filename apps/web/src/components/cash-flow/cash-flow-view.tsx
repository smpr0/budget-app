"use client";

import {
  type CashFlowPeriodType,
  type FlowGroupBy,
  buildSankey,
  flowAsText,
  formatCents,
  groupFlow,
  flowPeriodLabel,
  savingsRateLabel,
} from "@budget/core";
import { CASH_FLOW_MAX_PERIODS, type CashFlowFilter } from "@budget/validators";
import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, RotateCcwIcon } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { ChartCard, EmptyChart } from "@/components/reports/chart-parts";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTRPC } from "@/trpc/react";

import { drillHref } from "./drill-links";
import { FiltersSheet } from "./filters-sheet";
import { FlowList } from "./flow-list";
import { PeriodChart, PeriodTable, periodLegend } from "./period-chart";
import { downloadSvgAsPng, SankeyChart, SankeyTable } from "./sankey-chart";
import { Segmented } from "./segmented";
import { ShareMenu } from "./share-menu";

const PERIOD_OPTIONS = [
  { value: "month", label: "Monthly" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
] as const;

/** How many periods are loaded at first (and per "older" step), and how many bars show at once. */
const LOAD: Record<CashFlowPeriodType, number> = { month: 36, quarter: 16, year: 8 };
const WINDOW: Record<CashFlowPeriodType, number> = { month: 12, quarter: 8, year: 6 };

type View = "bar" | "sankey";
type SankeyGrouping = Extract<FlowGroupBy, "category" | "group" | "both">;

export function CashFlowView() {
  const trpc = useTRPC();
  const [type, setType] = useState<CashFlowPeriodType>("month");
  const [selected, setSelected] = useState<string | null>(null);
  const [count, setCount] = useState(LOAD.month);
  const [offset, setOffset] = useState(0);
  const [filters, setFilters] = useState<CashFlowFilter>({});
  const [view, setView] = useState<View | null>(null);
  const [grouping, setGrouping] = useState<SankeyGrouping>("category");
  const svgRef = useRef<SVGSVGElement | null>(null);

  const apiFilters = filters.accountIds || filters.categoryIds ? filters : undefined;
  const keep = { placeholderData: keepPreviousData };

  const periods = useQuery(trpc.cashFlow.periods.queryOptions({ type, count, filters: apiFilters }, keep));
  const currentKey = periods.data?.currentKey;
  const selectedKey = selected ?? currentKey;
  const breakdown = useQuery(trpc.cashFlow.breakdown.queryOptions(selectedKey ? { period: selectedKey, filters: apiFilters } : skipToken, keep));
  const accounts = useQuery(trpc.account.list.queryOptions());
  const categoryGroups = useQuery(trpc.category.list.queryOptions());

  const points = useMemo(() => periods.data?.points ?? [], [periods.data]);
  // Phones get fewer bars at once so the period labels never collide; the arrows reach the rest.
  const [chartWidth, setChartWidth] = useState(0);
  const measureChart = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setChartWidth(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const windowSize = chartWidth === 0 ? WINDOW[type] : Math.min(WINDOW[type], Math.max(4, Math.floor((chartWidth - 60) / 40)));
  const maxOffset = Math.max(0, points.length - windowSize);
  const effectiveOffset = Math.min(offset, maxOffset);
  const visible = points.slice(Math.max(0, points.length - effectiveOffset - windowSize), points.length - effectiveOffset);
  const canLoadMore = Boolean(periods.data?.hasOlder) && count < CASH_FLOW_MAX_PERIODS[type];
  const canGoOlder = effectiveOffset < maxOffset || canLoadMore;
  const step = Math.ceil(windowSize / 2);

  function changeType(next: CashFlowPeriodType) {
    setType(next);
    setSelected(null);
    setOffset(0);
    setCount(LOAD[next]);
    setView(null);
  }

  function older() {
    const target = offset + step;
    if (target > maxOffset && canLoadMore) setCount(Math.min(CASH_FLOW_MAX_PERIODS[type], count + LOAD[type]));
    setOffset(target);
  }

  function select(key: string) {
    // Choosing the selected period again, or the current one, goes back to the current period.
    setSelected(key === selectedKey || key === currentKey ? null : key);
  }

  const effectiveView: View = view ?? (type === "month" ? "bar" : "sankey");
  const data = breakdown.data;
  const hasMoney = (data?.incomeCents ?? 0) + (data?.spentCents ?? 0) > 0;
  const failed = periods.isError || breakdown.isError;
  const label = selectedKey ? flowPeriodLabel(selectedKey) : "";

  const sankey = useMemo(() => {
    if (!data) return null;
    return buildSankey(groupFlow(data.rows, data.categories, grouping, "income"), groupFlow(data.rows, data.categories, grouping, "expense"));
  }, [data, grouping]);

  const filterGroups = (categoryGroups.data ?? []).filter((group) => group.kind !== "transfer");

  return (
    <>
      <PageHeader title="Cash Flow" description="Where money came from and where it went, by month, quarter or year." />
      <HiddenAccountsNote count={periods.data?.hiddenAccountCount} />

      {failed ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your cash flow. Try refreshing the page.</p>
      ) : !periods.data ? (
        <Skeleton className="h-80" />
      ) : (
        <ChartCard
          title="Cash flow"
          summary={periods.data.points.some((p) => p.incomeCents + p.spentCents > 0) ? "Select a bar to see that period below." : "No income or spending yet."}
          legend={periodLegend}
          updating={periods.isPlaceholderData}
          action={
            <>
              <Segmented label="Period" value={type} options={PERIOD_OPTIONS} onChange={changeType} />
              <FiltersSheet
                accounts={accounts.data?.items ?? []}
                groups={filterGroups}
                value={filters}
                onApply={(next) => {
                  setFilters(next);
                  setSelected(null);
                  setOffset(0);
                }}
              />
            </>
          }
          chart={
            <div ref={measureChart} className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Button variant="outline" size="icon-sm" aria-label="Show older periods" disabled={!canGoOlder} onClick={older}>
                  <ChevronLeftIcon />
                </Button>
                <p className="text-xs text-muted-foreground">{visible.length > 0 ? `${visible[0]!.label} to ${visible[visible.length - 1]!.label}` : ""}</p>
                <Button variant="outline" size="icon-sm" aria-label="Show newer periods" disabled={effectiveOffset === 0} onClick={() => setOffset(Math.max(0, effectiveOffset - step))}>
                  <ChevronRightIcon />
                </Button>
              </div>
              {selectedKey && <PeriodChart points={visible} selectedKey={selectedKey} onSelect={select} />}
            </div>
          }
          table={selectedKey ? <PeriodTable points={visible} selectedKey={selectedKey} onSelect={select} /> : null}
        />
      )}

      {selectedKey && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold sm:text-2xl" aria-live="polite">
              {label}
              {data?.partial && <span className="ml-2 text-sm font-normal text-muted-foreground">(so far)</span>}
            </h2>
            {selected !== null && (
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                <RotateCcwIcon />
                Reset
              </Button>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            View
            <select
              value={effectiveView}
              onChange={(event) => setView(event.target.value as View)}
              className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground dark:bg-input/30"
            >
              <option value="bar">Bar chart</option>
              <option value="sankey">Sankey diagram</option>
            </select>
          </label>
        </div>
      )}

      {data && (
        <div className={`grid grid-cols-2 gap-3 transition-opacity lg:grid-cols-4 lg:gap-4 ${breakdown.isPlaceholderData ? "opacity-60" : ""}`}>
          <Tile label="Income" value={formatCents(data.incomeCents)} className="text-viz-income" />
          <Tile label="Expenses" value={formatCents(data.spentCents)} className="text-viz-spending" />
          <Tile label="Total savings" value={formatCents(data.savingsCents)} />
          <Tile label="Savings rate" value={savingsRateLabel(data.incomeCents, data.spentCents)} />
        </div>
      )}
      {selectedKey && !data && !failed && <Skeleton className="h-24" />}

      {data &&
        (!hasMoney ? (
          <EmptyChart>No income or spending in this period.</EmptyChart>
        ) : effectiveView === "bar" ? (
          <>
            <FlowList title="Income" side="income" rows={data.rows} categories={data.categories} flowPeriodLabel={label} />
            <FlowList title="Expenses" side="expense" rows={data.rows} categories={data.categories} flowPeriodLabel={label} />
          </>
        ) : (
          sankey && (
            <ChartCard
              title="Sankey diagram"
              summary={`${label}: income flows into one total, then out to expenses and savings.`}
              updating={breakdown.isPlaceholderData}
              action={
                <>
                  <Segmented
                    label="Group the diagram by"
                    value={grouping}
                    options={[
                      { value: "category", label: "Category" },
                      { value: "group", label: "Group" },
                      { value: "both", label: "Both" },
                    ]}
                    onChange={setGrouping}
                  />
                  <ShareMenu
                    text={() => flowAsText(`Cash flow, ${label}`, sankey.nodes.filter((n) => n.kind !== "center").map((n) => ({ name: n.name, cents: n.cents, share: n.share })), formatCents)}
                    onDownloadImage={() => {
                      if (svgRef.current) downloadSvgAsPng(svgRef.current, `cash-flow-${selectedKey}.png`).catch(() => toast.error("Couldn't save the image"));
                    }}
                  />
                </>
              }
              chart={<SankeyChart data={sankey} title={`Cash flow for ${label}`} svgRef={svgRef} hrefFor={(node) => (node.key === undefined ? null : drillHref(grouping, node.key))} />}
              table={<SankeyTable data={sankey} />}
            />
          )
        ))}
    </>
  );
}

function Tile({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <Card size="sm">
      <CardHeader className="items-center text-center">
        <CardTitle className={`text-xl tabular-nums sm:text-2xl ${className ?? ""}`}>{value}</CardTitle>
        <CardDescription>{label}</CardDescription>
      </CardHeader>
    </Card>
  );
}
